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
 * @since         4.8.2
 */
import getActiveAccountService from "./getActiveAccountService";
import GetLegacyAccountService from "./getLegacyAccountService";
import MockExtension from "../../../../../test/mocks/mockExtension";
import UserModel from "../../model/user/userModel";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AccountEntity from "../../model/entity/account/accountEntity";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { storeActiveAccount, writeStoredAccounts } from "../local_storage/accountLocalStorage.test.data";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";

describe("GetActiveAccountService", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    await MockExtension.withConfiguredAccount();
  });

  it("GetActiveAccountService:get", async () => {
    expect.assertions(1);
    // spy function
    jest.spyOn(GetLegacyAccountService, "get");
    // execution
    await getActiveAccountService.get();
    // expectations
    expect(GetLegacyAccountService.get).toHaveBeenCalledTimes(1);
  });

  it("GetActiveAccountService:get should call GetLegacyAccountService if no account is in account local storage", async () => {
    expect.assertions(3);
    // spy function
    jest.spyOn(UserModel.prototype, "findOne").mockImplementation(() => ({ role: { name: "admin" } }));
    jest.spyOn(GetLegacyAccountService, "get");
    // execution
    const account = await getActiveAccountService.get({ role: true });
    const account2 = await getActiveAccountService.get({ role: true });
    const account3 = await getActiveAccountService.get();
    // expectations
    expect(GetLegacyAccountService.get).toHaveBeenCalledTimes(3);
    expect(account).toStrictEqual(account2);
    expect(account3.roleName).toBeNull();
  });

  it("GetActiveAccountService:get should get account is in account local storage if any", async () => {
    expect.assertions(3);
    const accountDto = defaultAccountDto();
    // spy function
    jest.spyOn(GetLegacyAccountService, "get");
    jest.spyOn(AccountLocalStorage, "getAndVerifyActiveAccount").mockImplementation(() => accountDto);
    // execution
    const account = await getActiveAccountService.get();
    const account2 = await getActiveAccountService.get();
    // expectations
    expect(GetLegacyAccountService.get).not.toHaveBeenCalled();
    expect(AccountLocalStorage.getAndVerifyActiveAccount).toHaveBeenCalledTimes(2);
    expect(account).toStrictEqual(account2);
  });

  it("GetActiveAccountService:get should return the account stored in the account local storage once its signature is verified", async () => {
    expect.assertions(2);
    const storedAccount = new AccountEntity(defaultAccountDto());
    await storeActiveAccount(storedAccount);
    jest.spyOn(GetLegacyAccountService, "get");
    // execution
    const account = await getActiveAccountService.get();
    // expectations
    expect(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN)).toStrictEqual(
      storedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
    );
    expect(GetLegacyAccountService.get).not.toHaveBeenCalled();
  });
  // TODO: activate when verify is mandatory
  it.skip.each([
    {
      scenario: "has been tampered",
      tamper: (dto) => writeStoredAccounts([{ ...dto, server_public_armored_key: pgpKeys.admin.public }]),
      error: "Signed digest did not match",
    },
    {
      scenario: "is not signed",
      tamper: () => browser.storage.local.remove(AccountLocalStorage.ACCOUNTS_METADATA_LOCAL_STORAGE_KEY),
      error: EntityValidationError,
    },
  ])(
    "GetActiveAccountService:get should return the unverified account and not fall back to the legacy account if the stored account $scenario",
    // eslint-disable-next-line no-unused-vars
    async ({ tamper, error }) => {
      expect.assertions(2);
      const storedAccountDto = await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      await tamper(storedAccountDto);
      AccountLocalStorage.flushCache();
      jest.spyOn(GetLegacyAccountService, "get");
      // execution
      // Should throw an error when verification will be mandatory
      //await expect(getActiveAccountService.get()).rejects.toThrow(error);
      await expect(getActiveAccountService.get()).resolves.toBeInstanceOf(AccountEntity);
      // expectations
      expect(GetLegacyAccountService.get).not.toHaveBeenCalled();
    },
  );
});
