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
 */
import AuthLogoutService from "passbolt-styleguide/src/shared/services/api/auth/AuthLogoutService";
import PostLogoutService from "../../service/auth/postLogoutService";
import FindAndUpdateActiveSessionSessionStorageService from "../../service/activeSession/findAndUpdateActiveSessionSessionStorageService";
import PasswordDraftsSessionStorageService from "../../service/sessionStorage/passwordDraftsSessionStorageService";

class AuthModel {
  /**
   * Constructor
   *
   * @param {ApiClientOptions} apiClientOptions
   * @param {AccountEntity} account
   * @public
   */
  constructor(apiClientOptions, account) {
    this.authLogoutService = new AuthLogoutService(apiClientOptions);
    this.findAndUpdateActiveSessionSessionStorageService = new FindAndUpdateActiveSessionSessionStorageService(
      account,
      apiClientOptions,
    );
  }

  /**
   * Logout
   * @returns {Promise<void>}
   */
  async logout() {
    // Flush the password drafts first, the server logout could fail and skip the post-logout cleanup.
    await PasswordDraftsSessionStorageService.flush();
    await this.authLogoutService.logout();
    // Mark the active session as signed out, before the post-logout cleanup flushes the storages.
    await this.findAndUpdateActiveSessionSessionStorageService.resetAuthentication();
    await PostLogoutService.exec();
  }
}

export default AuthModel;
