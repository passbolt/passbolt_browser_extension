/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         3.9.0
 */
import UserAlreadyLoggedInError from "../../error/userAlreadyLoggedInError";
import Keyring from "../../model/keyring";
import CheckPassphraseService from "../../service/crypto/checkPassphraseService";
import UpdateSsoCredentialsService from "../../service/account/updateSsoCredentialsService";
import UserRememberMeLatestChoiceLocalStorage from "../../service/local_storage/userRememberMeLatestChoiceLocalStorage";
import UserRememberMeLatestChoiceEntity from "../../model/entity/rememberMe/userRememberMeLatestChoiceEntity";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import PostLoginService from "../../service/auth/postLoginService";
import AuthVerifyLoginChallengeService from "../../service/auth/authVerifyLoginChallengeService";
import KeepSessionAliveService from "../../service/session_storage/keepSessionAliveService";
import GetOrFindActiveSessionService from "../../service/activeSession/getOrFindActiveSessionService";
import ActiveSessionSessionStorage from "../../service/session_storage/activeSessionSessionStorage";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";
import MigrateUserAccountService from "../../service/account/migrateUserAccountService";
import ReplaceServerKeyService from "../../service/auth/replaceServerKeyService";

class AuthLoginController {
  /**
   * AuthLoginController constructor
   * @param {Worker} worker
   * @param {string} requestId uuid
   * @param {ApiClientOptions} apiClientOptions the api client options
   * @param {AccountEntity} account The user account
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.account = account;
    this.apiClientOptions = apiClientOptions;
    this.authVerifyLoginChallengeService = new AuthVerifyLoginChallengeService(apiClientOptions);
    this.updateSsoCredentialsService = new UpdateSsoCredentialsService(apiClientOptions, account);
    this.checkPassphraseService = new CheckPassphraseService(new Keyring());
    this.userRememberMeLatestChoiceLocalStorage = new UserRememberMeLatestChoiceLocalStorage(account);
    this.getOrFindActiveSessionService = new GetOrFindActiveSessionService(account, apiClientOptions);
    this.activeSessionSessionStorage = new ActiveSessionSessionStorage(account);
    this.replaceServerKeyService = new ReplaceServerKeyService(apiClientOptions);
  }

  /**
   * Wrapper of exec function to run it with worker.
   *
   * @param {string} passphrase The passphrase to decryt the private key
   * @param {boolean} remember whether to remember the passphrase or not
   * @param {boolean} shouldRefreshCurrentTab should refresh the current tab
   * @param {boolean} isNewServerKeyAccepted Has the user accepted a new server key on the login page, default false
   * @return {Promise<void>}
   */
  async _exec(passphrase, remember, shouldRefreshCurrentTab = false, isNewServerKeyAccepted = false) {
    try {
      await this.exec(passphrase, remember, shouldRefreshCurrentTab, isNewServerKeyAccepted);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Attemps to sign in the current user.
   *
   * @param {string} passphrase The passphrase to decryt the private key
   * @param {boolean} rememberMe whether to remember the passphrase
   * @param {boolean} shouldRefreshCurrentTab Should the controller calls for a refresh of the current running tab, default false
   *   (bool) false|undefined if should not remember
   * @param {boolean} isNewServerKeyAccepted Has the user accepted a new server key on the login page
   * @return {Promise<void>}
   */
  async exec(passphrase, rememberMe, shouldRefreshCurrentTab, isNewServerKeyAccepted) {
    if (typeof passphrase === "undefined") {
      throw new Error("A passphrase is required.");
    }
    if (typeof passphrase !== "string") {
      throw new Error("The passphrase should be a string.");
    }
    if (typeof rememberMe !== "undefined" && typeof rememberMe !== "boolean") {
      throw new Error("The rememberMe should be a boolean.");
    }

    /*
     * In order to generate the SSO kit, a call to the API is made to retrieve the SSO settings and ensure it's needed.
     * But, for this call we must be logged out or fully logged in (with MFA).
     * In the case when MFA is required, finding the SSO settings is blocked as MFA is demanded.
     * So in order to proceed with the SSO kit and ensure to encrypt a working passphrase, we do a passphrase check first.
     * Then we proceed with the SSO kit and afterward the login process.
     */
    await this.checkPassphraseService.checkPassphrase(passphrase);
    if (isNewServerKeyAccepted) {
      // The new server key accepted on the login page is saved now that the passphrase is known to sign the account.
      await this.replaceServerKeyService.exec(this.account, passphrase);
    }
    try {
      await this.updateSsoCredentialsService.updateSsoKitIfNeeded(passphrase);
    } catch (e) {
      // If something goes wrong we just log the error and do not block the login
      console.error(e);
    }

    try {
      await this.authVerifyLoginChallengeService.verifyAndValidateLoginChallenge(
        this.account.userKeyFingerprint,
        this.account.userPrivateArmoredKey,
        passphrase,
      );
      /*
       * Post login operations
       * MFA may not be complete yet, so no need to preload things here
       */
      if (rememberMe) {
        await Promise.all([PassphraseStorageService.set(passphrase, -1), KeepSessionAliveService.start()]);
      } else {
        await PassphraseStorageService.set(passphrase, 60);
      }

      const activeAccount = await AccountLocalStorage.getActiveAccount();
      if (!activeAccount) {
        try {
          // Migrate legacy account
          await MigrateUserAccountService.migrate(this.account, passphrase);
        } catch (error) {
          // Do not block the user if the migration failed and continue to use legacy account
          console.warn(error);
        }
      }

      await PostLoginService.exec(this.account, this.apiClientOptions);
      await this.registerRememberMeOption(rememberMe);
    } catch (error) {
      if (!(error instanceof UserAlreadyLoggedInError)) {
        throw error;
      }
    }

    if (shouldRefreshCurrentTab) {
      await this.redirectToApp();
    }
  }

  /**
   * Redirect the user to the application
   * @returns {Promise<void>}
   */
  async redirectToApp() {
    const url = this.account.domain;
    browser.tabs.update(this.worker.tab.id, { url });
  }

  /**
   * Handles the registration of the rememberMe choice from the user so it can be used next time.
   * @param {boolean} rememberMe
   * @returns {Promise<void>}
   */
  async registerRememberMeOption(rememberMe) {
    const duration = rememberMe ? -1 : 0;
    const userRememberMeLatestChoiceEntity = new UserRememberMeLatestChoiceEntity({ duration });
    await this.userRememberMeLatestChoiceLocalStorage.set(userRememberMeLatestChoiceEntity);
  }
}

export default AuthLoginController;
