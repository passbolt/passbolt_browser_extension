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
 * @since         5.19.0
 */
import ThemeLocalStorage from "../local_storage/themeLocalStorage";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import GetActiveAccountService from "./getActiveAccountService";

class GetLegacyUserSettingsService {
  /**
   * Get the user settings in the legacy config format to be read by the UI.
   * Creates legacy data from an account with theme and locale and fallback
   * to passbolt_data if no account
   * @returns {Promise<object>}
   * @throws {Error} If there is no accoutn
   */
  static async get() {
    // TODO: GetActiveAccountService will read from accounts or fall back to _passbolt_data and eventually completely deprecate the legacy _passbolt_data
    const account = await GetActiveAccountService.get();
    const theme = await new ThemeLocalStorage(account).getData();
    const locale = await new LocaleLocalStorage(account).getData();

    // TODO: should be removed with the removal of legacy _passbolt_data as theme and locale are dervied from LS
    const { _passbolt_data: legacyData } = await browser.storage.local.get("_passbolt_data");
    return {
      "user.id": account.userId,
      "user.username": account.username,
      "user.firstname": account.firstName,
      "user.lastname": account.lastName,
      "user.settings.trustedDomain": account.domain,
      "user.settings.securityToken.code": account.securityToken.code,
      "user.settings.securityToken.color": account.securityToken.color,
      "user.settings.securityToken.textColor": account.securityToken.textcolor,
      "user.settings.theme": theme?.name ?? legacyData?.config?.["user.settings.theme"],
      "user.settings.locale": locale?.locale ?? legacyData?.config?.["user.settings.locale"],
    };
  }

  /**
   * Get the user settings from legacy _passbolt_data for an account not in accounts LS
   */
  static async getFromLegacyPassboltData() {
    const { _passbolt_data: passboltData } = await browser.storage.local.get("_passbolt_data");
    if (!passboltData?.config) {
      throw new Error("No account is configured");
    }
    return passboltData.config;
  }
}

export default GetLegacyUserSettingsService;
