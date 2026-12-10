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
import GetLegacyUserSettingsService from "./getLegacyUserSettingsService";
import GetActiveAccountService from "./getActiveAccountService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import ThemeLocalStorage from "../local_storage/themeLocalStorage";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import ChangeThemeEntity from "../../model/entity/theme/change/ChangeThemeEntity";
import LocaleEntity from "../../model/entity/locale/localeEntity";

describe("GetLegacyUserSettingsService", () => {
  let account;

  beforeEach(async () => {
    jest.clearAllMocks();
    account = new AccountEntity(defaultAccountDto());
    jest.spyOn(GetActiveAccountService, "get").mockImplementation(() => account);
    // flush account related storage before each.
    await browser.storage.local.remove("_passbolt_data");
    await new ThemeLocalStorage(account).flush();
    await new LocaleLocalStorage(account).flush();
  });

  describe("::get", () => {
    it("Should build the user settings from the active account, its theme and its locale.", async () => {
      expect.assertions(1);
      await new ThemeLocalStorage(account).setData(new ChangeThemeEntity({ name: "midgar" }));
      await new LocaleLocalStorage(account).setData(new LocaleEntity({ locale: "fr-FR" }));

      const userSettings = await GetLegacyUserSettingsService.get();

      expect(userSettings).toStrictEqual({
        "user.id": account.userId,
        "user.username": account.username,
        "user.firstname": account.firstName,
        "user.lastname": account.lastName,
        "user.settings.trustedDomain": account.domain,
        "user.settings.securityToken.code": account.securityToken.code,
        "user.settings.securityToken.color": account.securityToken.color,
        "user.settings.securityToken.textColor": account.securityToken.textcolor,
        "user.settings.theme": "midgar",
        "user.settings.locale": "fr-FR",
      });
    });

    it("Should return the legacy passbolt data theme and locale if they are not stored yet.", async () => {
      expect.assertions(2);
      const config = { "user.settings.theme": "solarized_dark", "user.settings.locale": "de-DE" };
      await browser.storage.local.set({ _passbolt_data: { config } });

      const userSettings = await GetLegacyUserSettingsService.get();

      expect(userSettings["user.settings.theme"]).toEqual("solarized_dark");
      expect(userSettings["user.settings.locale"]).toEqual("de-DE");
    });

    it("Should prefer the stored theme and locale over the legacy passbolt data.", async () => {
      expect.assertions(2);
      const config = { "user.settings.theme": "solarized_dark", "user.settings.locale": "de-DE" };
      await browser.storage.local.set({ _passbolt_data: { config } });
      await new ThemeLocalStorage(account).setData(new ChangeThemeEntity({ name: "midgar" }));
      await new LocaleLocalStorage(account).setData(new LocaleEntity({ locale: "fr-FR" }));

      const userSettings = await GetLegacyUserSettingsService.get();

      expect(userSettings["user.settings.theme"]).toEqual("midgar");
      expect(userSettings["user.settings.locale"]).toEqual("fr-FR");
    });

    it("Should return an undefined theme and locale if they are neither stored nor in the legacy passbolt data.", async () => {
      expect.assertions(2);

      const userSettings = await GetLegacyUserSettingsService.get();

      expect(userSettings["user.settings.theme"]).toBeUndefined();
      expect(userSettings["user.settings.locale"]).toBeUndefined();
    });

    it("Should throw if there is no active account.", async () => {
      expect.assertions(1);
      const error = new Error("No account is configured.");
      jest.spyOn(GetActiveAccountService, "get").mockImplementation(() => Promise.reject(error));

      await expect(() => GetLegacyUserSettingsService.get()).rejects.toThrow(error);
    });
  });
});
