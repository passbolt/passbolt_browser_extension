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
 * @since         3.0.0
 */
import User from "../../model/user";
import SsoKitTemporaryStorageService from "../../service/session_storage/ssoKitTemporaryStorageService";
import SsoDataStorage from "../../service/indexedDB_storage/ssoDataStorage";
import SsoKitServerPartModel from "../../model/sso/ssoKitServerPartModel";
import FindAndUpdateUserSettingsService from "../../service/userSettings/findAndUpdateUserSettingsService";

/**
 * React application bootstrap.
 *
 * @deprecated The application should load what required. The background page shouldn't bootstrap
 *   what the application needs.
 */
class AppInitController {
  /**
   * @constructor
   * @param {AccountEntity} account The user account
   * @param {ApiClientOptions} apiClientOptions The api client options
   */
  constructor(account, apiClientOptions) {
    this.findAndUpdateUserSettingsService = new FindAndUpdateUserSettingsService(account, apiClientOptions);
  }
  /**
   *
   * @returns {Promise<void>}
   */
  async main() {
    const user = User.getInstance();
    await this._findAndUpdateUserSettings();
    await this._finishSsoServerKitCreation(user);
  }

  /**
   * Find the user settings and update them in local storage
   * @returns {Promise<void>}
   * @private
   */
  async _findAndUpdateUserSettings() {
    try {
      await this.findAndUpdateUserSettingsService.findAndUpdate();
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Finish the step of SSO kit creation on the API side
   * @param {User} user the user to get information from
   * @returns {Promise<void>}
   * @private
   */
  async _finishSsoServerKitCreation(user) {
    try {
      const serverPartSsoKit = await SsoKitTemporaryStorageService.getAndFlush();
      if (!serverPartSsoKit) {
        return;
      }

      const sssoKitServerPartModel = new SsoKitServerPartModel(await user.getApiClientOptions());
      const ssoKit = await sssoKitServerPartModel.setupSsoKit(serverPartSsoKit);
      const ssoKitClientPart = await SsoDataStorage.get();
      ssoKitClientPart.id = ssoKit.id;
      await SsoDataStorage.updateLocalKitIdWith(ssoKitClientPart);
    } catch (e) {
      console.error(e);
      await SsoDataStorage.flush();
      await SsoKitTemporaryStorageService.flush();
    }
  }
}

export default AppInitController;
