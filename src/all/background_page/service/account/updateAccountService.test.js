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
import AccountAccountRecoveryEntity from "../../model/entity/account/accountAccountRecoveryEntity";
import { defaultAccountAccountRecoveryDto } from "../../model/entity/account/accountAccountRecoveryEntity.test.data";
import UpdateAccountService from "./updateAccountService";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import SecurityTokenEntity from "../../model/entity/securityToken/securityTokenEntity";
import { defaultSecurityTokenDto } from "../../model/entity/securityToken/SecurityTokenEntity.test.data";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";
import {
  verifyStoredAccountSignature,
  storeActiveAccount,
  writeStoredAccounts,
} from "../local_storage/accountLocalStorage.test.data";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import EncryptPrivateKeyService from "../crypto/encryptPrivateKeyService";

const NEW_PASSPHRASE = "ada new passphrase";

/**
 * Re-encrypt ada's private key with a new passphrase, as a passphrase change does.
 * @returns {Promise<string>} The armored private key encrypted with NEW_PASSPHRASE
 */
const rotateAdaPrivateKeyPassphrase = async () => {
  const decryptedPrivateKey = await DecryptPrivateKeyService.decryptArmoredKey(
    pgpKeys.ada.private,
    pgpKeys.ada.passphrase,
  );
  return (await EncryptPrivateKeyService.encrypt(decryptedPrivateKey, NEW_PASSPHRASE)).armor();
};

beforeEach(async () => {
  await browser.storage.local.clear();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe("UpdateAccountService", () => {
  describe("::updateServerPublicKey", () => {
    it("Should update the server public key of the active account and sign it", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      const service = new UpdateAccountService();
      // execution
      await service.updateServerPublicKey(pgpKeys.ada.public, pgpKeys.ada.passphrase);
      // expectations
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        server_public_armored_key: pgpKeys.ada.public,
      });
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should throw if the local storage cannot be written", async () => {
      expect.assertions(1);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      jest.spyOn(browser.storage.local, "set").mockImplementationOnce(() => Promise.reject(new Error("Write error")));
      const service = new UpdateAccountService();
      // execution
      await expect(service.updateServerPublicKey(pgpKeys.ada.public, pgpKeys.ada.passphrase)).rejects.toThrow(
        "Write error",
      );
    });

    it("Should log an error and not throw if no active account is stored", async () => {
      expect.assertions(3);
      // data
      const accountRecovery = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      await AccountLocalStorage.add(accountRecovery);
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      jest.spyOn(AccountLocalStorage, "updateActiveAccount");
      const service = new UpdateAccountService();
      // execution
      await service.updateServerPublicKey(pgpKeys.ada.public, pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalledWith(new Error("No active account is stored"));
      expect(AccountLocalStorage.updateActiveAccount).not.toHaveBeenCalled();
      expect(await AccountLocalStorage.get()).toStrictEqual([
        accountRecovery.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
      ]);
    });

    it("Should throw and not update the local storage if the stored account is not valid", async () => {
      expect.assertions(2);
      // data
      const invalidAccountDto = defaultAccountDto({ user_id: "not-a-uuid" });
      await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: [invalidAccountDto] });
      const service = new UpdateAccountService();
      // execution
      await expect(service.updateServerPublicKey(pgpKeys.ada.public, pgpKeys.ada.passphrase)).rejects.toThrow();
      // expectations
      expect(await AccountLocalStorage.get()).toStrictEqual([invalidAccountDto]);
    });

    it("Should throw and not update the local storage if the server key is not a string", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      const service = new UpdateAccountService();
      // execution
      await expect(service.updateServerPublicKey(42, pgpKeys.ada.passphrase)).rejects.toThrow();
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });
  });

  describe("::updateActiveAccount (verification)", () => {
    it("Should update and re-sign a stored account even if its signature does not verify it", async () => {
      expect.assertions(2);
      // data
      const storedAccountDto = await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      const tamperedAccountDto = { ...storedAccountDto, server_public_armored_key: pgpKeys.admin.public };
      await writeStoredAccounts([tamperedAccountDto]);
      const service = new UpdateAccountService();
      // execution
      await service.updateNames("Grace", "Hopper", pgpKeys.ada.passphrase);
      // expectations
      // Should log with console.error and not re-sign the account when verification will be mandatory
      expect(console.warn).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining("Signed digest did not match") }),
      );
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual({
        ...tamperedAccountDto,
        first_name: "Grace",
        last_name: "Hopper",
      });
    });
  });

  describe("::updatePrivateKey", () => {
    it("Should store the private key encrypted with the new passphrase and sign the account with it", async () => {
      expect.assertions(4);
      // data
      await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      const newPrivateArmoredKey = await rotateAdaPrivateKeyPassphrase();
      const service = new UpdateAccountService();
      // execution
      await service.updatePrivateKey(newPrivateArmoredKey, NEW_PASSPHRASE);
      // expectations
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto.user_private_armored_key).toStrictEqual(newPrivateArmoredKey);
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
      await expect(AccountLocalStorage.getAndVerifyActiveAccount()).resolves.toStrictEqual(storedAccountDto);
      // The stored key is the one the new passphrase decrypts, as the sign-in requires.
      await expect(
        DecryptPrivateKeyService.decryptArmoredKey(storedAccountDto.user_private_armored_key, NEW_PASSPHRASE),
      ).resolves.toBeDefined();
    });

    it("Should throw and not update the local storage if the passphrase does not decrypt the new private key", async () => {
      expect.assertions(2);
      // data
      const storedAccountDto = await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      const newPrivateArmoredKey = await rotateAdaPrivateKeyPassphrase();
      const service = new UpdateAccountService();
      // execution
      await expect(service.updatePrivateKey(newPrivateArmoredKey, pgpKeys.ada.passphrase)).rejects.toThrow(
        InvalidMasterPasswordError,
      );
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should update and re-sign the account even if its signature does not verify it", async () => {
      expect.assertions(2);
      // data
      const storedAccountDto = await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      const tamperedAccountDto = { ...storedAccountDto, server_public_armored_key: pgpKeys.admin.public };
      await writeStoredAccounts([tamperedAccountDto]);
      const newPrivateArmoredKey = await rotateAdaPrivateKeyPassphrase();
      const service = new UpdateAccountService();
      // execution
      // Should throw "Signed digest did not match" and not re-sign the account when verification will be mandatory
      await expect(service.updatePrivateKey(newPrivateArmoredKey, NEW_PASSPHRASE)).resolves.toBeUndefined();
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual({
        ...tamperedAccountDto,
        user_private_armored_key: newPrivateArmoredKey,
      });
    });

    it("Should log an error and not throw if no active account is stored", async () => {
      expect.assertions(2);
      // data
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updatePrivateKey(await rotateAdaPrivateKeyPassphrase(), NEW_PASSPHRASE);
      // expectations
      expect(console.error).toHaveBeenCalledWith(new Error("No active account is stored"));
      expect(await AccountLocalStorage.get()).toStrictEqual([]);
    });
  });

  describe("::updateNames", () => {
    it("Should update the names of the active account and sign it", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      const service = new UpdateAccountService();
      // execution
      await service.updateNames("Grace", "Hopper", pgpKeys.ada.passphrase);
      // expectations
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        first_name: "Grace",
        last_name: "Hopper",
      });
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should log an error, not throw and not update the local storage if the passphrase is wrong", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateNames("Grace", "Hopper", "wrong passphrase");
      // expectations
      expect(console.error).toHaveBeenCalledWith(expect.any(InvalidMasterPasswordError));
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should log an error and not throw if no active account is stored", async () => {
      expect.assertions(2);
      // data
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateNames("Grace", "Hopper", pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalledWith(new Error("No active account is stored"));
      expect(await AccountLocalStorage.get()).toStrictEqual([]);
    });

    it("Should log an error, not throw and not update the local storage if the names are not valid", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateNames(42, "Hopper", pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalled();
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should log an error and not throw if the local storage cannot be written", async () => {
      expect.assertions(1);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      const error = new Error("Write error");
      jest.spyOn(browser.storage.local, "set").mockImplementationOnce(() => Promise.reject(error));
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateNames("Grace", "Hopper", pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });

  describe("::updateSecurityToken", () => {
    it("Should update the security token of the active account and sign it", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      const securityToken = new SecurityTokenEntity(defaultSecurityTokenDto({ code: "ZZZ", color: "#ff0000" }));
      const service = new UpdateAccountService();
      // execution
      await service.updateSecurityToken(securityToken, pgpKeys.ada.passphrase);
      // expectations
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        security_token: securityToken.toDto(),
      });
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should log an error, not throw and not update the local storage if the passphrase is wrong", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateSecurityToken(
        new SecurityTokenEntity(defaultSecurityTokenDto({ code: "ZZZ" })),
        "wrong passphrase",
      );
      // expectations
      expect(console.error).toHaveBeenCalledWith(expect.any(InvalidMasterPasswordError));
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });
    it("Should log an error and not throw if no active account is stored", async () => {
      expect.assertions(2);
      // data
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateSecurityToken(new SecurityTokenEntity(defaultSecurityTokenDto()), pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalledWith(new Error("No active account is stored"));
      expect(await AccountLocalStorage.get()).toStrictEqual([]);
    });

    it("Should log an error, not throw and not update the local storage if the security token is not valid", async () => {
      expect.assertions(2);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      // execution
      await service.updateSecurityToken({ code: 42 }, pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalled();
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should log an error and not throw if the local storage cannot be written", async () => {
      expect.assertions(1);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      const error = new Error("Write error");
      jest.spyOn(browser.storage.local, "set").mockImplementationOnce(() => Promise.reject(error));
      jest.spyOn(console, "error").mockImplementation(jest.fn());
      const service = new UpdateAccountService();
      // execution
      await service.updateSecurityToken(new SecurityTokenEntity(defaultSecurityTokenDto()), pgpKeys.ada.passphrase);
      // expectations
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });
});
