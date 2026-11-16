/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         5.18.0
 */
import { PASSKEY_PROMPT_PURPOSE_UNLOCK } from "passbolt-styleguide/src/shared/constants/passkey.const";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetPassphraseService from "../passphrase/getPassphraseService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import PasskeyVerificationModeService from "./passkeyVerificationModeService";

/**
 * Gets the passphrase a passkey ceremony needs, and whether the user verified themselves.
 */
class PasskeyUserVerificationService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.getPassphraseService = new GetPassphraseService(account);
    this.passkeyVerificationModeService = new PasskeyVerificationModeService(account, apiClientOptions);
  }

  /**
   * Get the passphrase. A site requiring verification gets it as the organisation policy and the user's preference
   * decide (see PasskeyVerificationModeService), and the user is verified. Otherwise a remembered passphrase is used
   * without verifying the user, and a site discouraging verification is never told the user verified.
   * @param {Worker} worker The worker of the user's choice: QuickAccess or the in-form menu.
   * @param {string} userVerification "required", "preferred" or "discouraged".
   * @param {string} rpId The relying party id the prompts name.
   * @param {string} ceremony "create" or "get".
   * @returns {Promise<{passphrase: string, userVerified: boolean}>}
   * @throws {UserAbortsOperationError} If the user closes the choice screen or the passphrase prompt.
   */
  async getPassphrase(worker, userVerification, rpId, ceremony) {
    if (userVerification === "required") {
      return { passphrase: await this.getVerifiedPassphrase(worker, rpId, ceremony), userVerified: true };
    }

    const storedPassphrase = await PassphraseStorageService.get();
    if (storedPassphrase) {
      return { passphrase: storedPassphrase, userVerified: false };
    }
    const passphrase = await this.promptPassphrase(worker);
    return { passphrase, userVerified: userVerification !== "discouraged" };
  }

  /**
   * Get the passphrase of a request requiring user verification: the remembered one when the user's preference lets
   * the unlocked session count, otherwise the passkey prompt.
   * @param {Worker} worker The worker of the user's choice.
   * @param {string} rpId The relying party id.
   * @param {string} ceremony "create" or "get".
   * @returns {Promise<string>}
   * @private
   */
  async getVerifiedPassphrase(worker, rpId, ceremony) {
    const purpose = await this.passkeyVerificationModeService.getPromptPurpose(worker, rpId);
    if (purpose === PASSKEY_PROMPT_PURPOSE_UNLOCK) {
      const storedPassphrase = await PassphraseStorageService.get();
      if (storedPassphrase) {
        return storedPassphrase;
      }
    }
    return this.promptPassphrase(worker, { passkeyPrompt: { rpId, purpose, ceremony } });
  }

  /**
   * Prompt for the passphrase: QuickAccess shows the prompt itself, the in-form menu opens QuickAccess for it.
   * @param {Worker} worker The worker of the user's choice.
   * @param {object} [options] The prompt options, see GetPassphraseService.requestPassphrase.
   * @returns {Promise<string>}
   * @private
   */
  promptPassphrase(worker, options) {
    return worker.name === InformMenuPagemod.appName
      ? this.getPassphraseService.promptPassphraseInQuickAccess(options)
      : this.getPassphraseService.requestPassphrase(worker, options);
  }
}

export default PasskeyUserVerificationService;
