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
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import { assertType } from "../../utils/assertions";
import AccountEntity from "../../model/entity/account/accountEntity";
import { Config } from "../../model/config";
import ThemeLocalStorage from "../local_storage/themeLocalStorage";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import ChangeThemeEntity from "../../model/entity/theme/change/ChangeThemeEntity";
import LocaleEntity from "../../model/entity/locale/localeEntity";

class MigrateUserAccountService {
  /**
   * Migrate a user account from passbolt data to an account type "Account" in the local storage
   * @param {AccountEntity} account The account
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   */
  static async migrate(account, passphrase) {
    assertType(account, AccountEntity);
    await AccountLocalStorage.addActiveAccount(account, passphrase);
    await MigrateUserAccountService.migrateTheme(account);
    await MigrateUserAccountService.migrateLocale(account);
    // Flush the user passbolt_data
    Config.flushUser();
  }

  /**
   * Copy the legacy theme of passbolt data into the theme local storage of the account.
   * @param {AccountEntity} account The account
   * @returns {Promise<void>}
   * @private
   */
  static async migrateTheme(account) {
    const themeLocalStorage = new ThemeLocalStorage(account);
    const legacyTheme = Config.read("user.settings.theme");

    // invalid legacy theme or theme already in LS
    if (!legacyTheme || (await themeLocalStorage.getData())) {
      return;
    }
    try {
      await themeLocalStorage.setData(new ChangeThemeEntity({ name: legacyTheme }));
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Copy the legacy locale of passbolt data into the locale local storage of the account.
   * @param {AccountEntity} account The account
   * @returns {Promise<void>}
   * @private
   */
  static async migrateLocale(account) {
    const localeLocalStorage = new LocaleLocalStorage(account);
    const legacyLocale = Config.read("user.settings.locale");

    // Invalid legacy locale or locale already in LS
    if (!legacyLocale || (await localeLocalStorage.getData())) {
      return;
    }
    try {
      await localeLocalStorage.setData(new LocaleEntity({ locale: legacyLocale }));
    } catch (error) {
      console.error(error);
    }
  }
}

export default MigrateUserAccountService;
