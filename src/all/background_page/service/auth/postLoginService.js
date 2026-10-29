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
 * @since         4.7.0
 */

import toolbarService from "../toolbar/toolbarService";
import StartLoopAuthSessionCheckService from "./startLoopAuthSessionCheckService";
import InformCallToActionPagemod from "../../pagemod/informCallToActionPagemod";
import WorkerService from "../worker/workerService";
import SiteSettingsRuntimeCache from "../siteSettings/siteSettingsRuntimeCache";
import FindAndUpdateActiveSessionSessionStorageService from "../activeSession/findAndUpdateActiveSessionSessionStorageService";
import PasswordDraftsSessionStorageService from "../sessionStorage/passwordDraftsSessionStorageService";
import PasskeyContentScriptRegistrationService from "../passkey/passkeyContentScriptRegistrationService";

class PostLoginService {
  /**
   * Post login
   * @param {AccountEntity} account The user account
   * @param {ApiClientOptions} apiClientOptions The api client options
   * @returns {Promise<void>}
   */
  static async exec(account, apiClientOptions) {
    // Clear the in-memory site settings cache so the next authenticated read refetches.
    SiteSettingsRuntimeCache.flushAll();
    // A password draft never outlives a sign-in: it could belong to another account.
    await PasswordDraftsSessionStorageService.flush();
    // Record the online login transition (is_authenticated + login date) on the active session.
    const findAndUpdateActiveSessionSessionStorageService = new FindAndUpdateActiveSessionSessionStorageService(
      account,
      apiClientOptions,
    );
    await findAndUpdateActiveSessionSessionStorageService.authenticateOnline();
    // Start the session check first, so it never depends on the workers' ability to answer.
    await StartLoopAuthSessionCheckService.exec();
    await PostLoginService.sendLoginEventForWorkers();
    toolbarService.handleUserLoggedIn();
    // Decides at once when the account storages were kept since the last session; the next fetches decide otherwise.
    await PasskeyContentScriptRegistrationService.reconcile(account);
  }

  /**
   * Send login event on workers
   * @return {Promise<void>}
   */
  static async sendLoginEventForWorkers() {
    await WorkerService.emitOnWorkersWithName("passbolt.auth.after-login", [InformCallToActionPagemod.appName]);
  }
}

export default PostLoginService;
