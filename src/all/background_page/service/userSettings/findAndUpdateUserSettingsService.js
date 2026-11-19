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
 * @since         5.19.0
 */

import LocaleEntity from "../../model/entity/locale/localeEntity";
import ChangeThemeEntity from "../../model/entity/theme/change/ChangeThemeEntity";
import UserSettingsApiService from "../api/userSettings/userSettingsApiService";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import ThemeLocalStorage from "../local_storage/themeLocalStorage";

/**
 * The service aim to find and update the themes and locale for the account.
 */
export default class FindAndUpdateUserSettingsService {
  /**
   * Constructor.
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.userSettingsApiService = new UserSettingsApiService(apiClientOptions);
    this.localeLocalStorage = new LocaleLocalStorage(account);
    this.themeLocalStorage = new ThemeLocalStorage(account);
  }

  /**
   * Retrieve user settings from the API and store the locale and theme in the localStorage.
   *
   * @returns {Promise<void>}
   */
  async findAndUpdate() {
    const response = await this.userSettingsApiService.findAll();
    const userSettingsDto = response.body;

    const localeDto = userSettingsDto.find((userSettingDto) => userSettingDto.property === "locale");
    if (localeDto) {
      try {
        await this.localeLocalStorage.setData(new LocaleEntity({ locale: localeDto.value }));
      } catch (error) {
        console.error(error);
      }
    }

    const themeDto = userSettingsDto.find((userSettingDto) => userSettingDto.property === "theme");
    if (themeDto) {
      try {
        await this.themeLocalStorage.setData(new ChangeThemeEntity({ name: themeDto.value }));
      } catch (error) {
        console.error(error);
      }
    }
  }
}
