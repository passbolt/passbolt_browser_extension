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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import AccountAccountRecoveryEntity from "../../model/entity/account/accountAccountRecoveryEntity";
import { defaultAccountAccountRecoveryDto } from "../../model/entity/account/accountAccountRecoveryEntity.test.data";
import { Config } from "../../model/config";
import MigrateUserAccountService from "./migrateUserAccountService";
import ThemeLocalStorage from "../local_storage/themeLocalStorage";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import ChangeThemeEntity from "../../model/entity/theme/change/ChangeThemeEntity";
import LocaleEntity from "../../model/entity/locale/localeEntity";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";
import { verifyStoredAccountSignature } from "../local_storage/accountLocalStorage.test.data";

describe("MigrateUserAccountService", () => {
  let accountEntity, themeLocalStorage, localeLocalStorage;

  beforeEach(async () => {
    jest.restoreAllMocks();
    // console.error is a global mock (test/jest.setup.js), restoreAllMocks does not clear its calls
    jest.clearAllMocks();
    accountEntity = new AccountEntity(defaultAccountDto());
    themeLocalStorage = new ThemeLocalStorage(accountEntity);
    localeLocalStorage = new LocaleLocalStorage(accountEntity);
    await themeLocalStorage.flush();
    await localeLocalStorage.flush();
  });

  it("MigrateUserAccountService:migrate", async () => {
    expect.assertions(3);
    // data
    jest.spyOn(Config, "flushUser");
    // execution
    await MigrateUserAccountService.migrate(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    const storedAccountDto = await AccountLocalStorage.getActiveAccount();
    expect(storedAccountDto).toStrictEqual({
      ...defaultAccountDto(),
      signature: expect.any(String),
    });
    expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    expect(Config.flushUser).toHaveBeenCalled();
  });

  it("MigrateUserAccountService:migrate should not store the account nor flush the legacy user if the passphrase is wrong", async () => {
    expect.assertions(3);
    // data
    jest.spyOn(Config, "flushUser");
    // execution
    await expect(MigrateUserAccountService.migrate(accountEntity, "wrong passphrase")).rejects.toThrow(
      InvalidMasterPasswordError,
    );
    // expectations
    expect(await AccountLocalStorage.getActiveAccount()).toBeUndefined();
    expect(Config.flushUser).not.toHaveBeenCalled();
  });

  it("MigrateUserAccountService:migrate throw an error if not an account entity", async () => {
    expect.assertions(1);
    // data
    const accountAccountRecoveryEntity = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
    // execution
    expect(MigrateUserAccountService.migrate(accountAccountRecoveryEntity, pgpKeys.ada.passphrase)).rejects.toThrow(
      TypeError,
    );
  });

  it("MigrateUserAccountService:migrate should move the legacy theme and locale into their local storages", async () => {
    expect.assertions(4);
    // data
    Config.write("user.settings.theme", "midgar");
    Config.write("user.settings.locale", "fr-FR");
    // execution
    await MigrateUserAccountService.migrate(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    expect(await themeLocalStorage.getData()).toStrictEqual({ name: "midgar" });
    expect(await localeLocalStorage.getData()).toStrictEqual({ locale: "fr-FR" });
    expect(Config.read("user.settings.theme")).toBeUndefined();
    expect(Config.read("user.settings.locale")).toBeUndefined();
  });

  it("MigrateUserAccountService:migrate should keep the theme and locale already in their local storages", async () => {
    expect.assertions(2);
    // data
    Config.write("user.settings.theme", "midgar");
    Config.write("user.settings.locale", "fr-FR");
    await themeLocalStorage.setData(new ChangeThemeEntity({ name: "solarized_dark" }));
    await localeLocalStorage.setData(new LocaleEntity({ locale: "de-DE" }));
    // execution
    await MigrateUserAccountService.migrate(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    expect(await themeLocalStorage.getData()).toStrictEqual({ name: "solarized_dark" });
    expect(await localeLocalStorage.getData()).toStrictEqual({ locale: "de-DE" });
  });

  it("MigrateUserAccountService:migrate should not set the theme and locale if there is no legacy value", async () => {
    expect.assertions(2);
    // execution
    await MigrateUserAccountService.migrate(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    expect(await themeLocalStorage.getData()).toBeUndefined();
    expect(await localeLocalStorage.getData()).toBeUndefined();
  });

  it("MigrateUserAccountService:migrate should migrate the account even if the legacy theme and locale are invalid", async () => {
    expect.assertions(4);
    // data
    Config.write("user.settings.theme", "not a theme!");
    Config.write("user.settings.locale", "french");
    jest.spyOn(console, "error").mockImplementation(() => {});
    // execution
    await MigrateUserAccountService.migrate(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual({
      ...accountEntity.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
      signature: expect.any(String),
    });
    expect(await themeLocalStorage.getData()).toBeUndefined();
    expect(await localeLocalStorage.getData()).toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});
