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
import AddAccountService from "./addAccountService";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import AccountAccountRecoveryEntity from "../../model/entity/account/accountAccountRecoveryEntity";
import { defaultAccountAccountRecoveryDto } from "../../model/entity/account/accountAccountRecoveryEntity.test.data";
import { Config } from "../../model/config";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";
import { verifyStoredAccountSignature } from "../local_storage/accountLocalStorage.test.data";

describe("AddAccountService", () => {
  it("AddAccountService:addAccountAndImportKeyring", async () => {
    expect.assertions(6);
    // data
    const accountEntity = new AccountEntity(defaultAccountDto());
    const service = new AddAccountService();
    jest.spyOn(service.keyring, "importPrivate");
    jest.spyOn(service.keyring, "importPublic");
    jest.spyOn(service.keyring, "importServerPublicKey");
    jest.spyOn(Config, "flushUser");
    // execution
    await service.addAccountAndImportKeyring(accountEntity, pgpKeys.ada.passphrase);
    // expectations
    const storedAccountDto = await AccountLocalStorage.getActiveAccount();
    expect(storedAccountDto).toStrictEqual({
      ...defaultAccountDto(),
      signature: expect.any(String),
    });
    expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    expect(service.keyring.importPrivate).toHaveBeenCalledWith(accountEntity.userPrivateArmoredKey);
    expect(service.keyring.importPublic).toHaveBeenCalledWith(accountEntity.userPublicArmoredKey, accountEntity.userId);
    expect(service.keyring.importServerPublicKey).toHaveBeenCalledWith(
      accountEntity.serverPublicArmoredKey,
      accountEntity.domain,
    );
    expect(Config.flushUser).toHaveBeenCalled();
  });

  it("AddAccountService:addAccountAndImportKeyring throw an error if not an account entity", async () => {
    expect.assertions(1);
    // data
    const accountAccountRecoveryEntity = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
    // execution
    const service = new AddAccountService();
    expect(service.addAccountAndImportKeyring(accountAccountRecoveryEntity, pgpKeys.ada.passphrase)).rejects.toThrow(
      TypeError,
    );
  });

  it("AddAccountService:addAccountAndImportKeyring should not store the account nor import the keyring if the passphrase is wrong", async () => {
    expect.assertions(3);
    // data
    const accountEntity = new AccountEntity(defaultAccountDto());
    const service = new AddAccountService();
    jest.spyOn(service.keyring, "importPrivate");
    // execution
    await expect(service.addAccountAndImportKeyring(accountEntity, "wrong passphrase")).rejects.toThrow(
      InvalidMasterPasswordError,
    );
    // expectations
    expect(await AccountLocalStorage.getActiveAccount()).toBeUndefined();
    expect(service.keyring.importPrivate).not.toHaveBeenCalled();
  });
});
