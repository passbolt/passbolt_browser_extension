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
 * @since         3.6.0
 */
import { v4 as uuidv4 } from "uuid";
import AccountLocalStorage from "./accountLocalStorage";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AccountEntity from "../../model/entity/account/accountEntity";
import AccountAccountRecoveryEntity from "../../model/entity/account/accountAccountRecoveryEntity";
import { defaultAccountAccountRecoveryDto } from "../../model/entity/account/accountAccountRecoveryEntity.test.data";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import SignMessageService from "../crypto/signMessageService";
import {
  defaultAccountSignature,
  signAccountDto,
  verifyStoredAccountSignature,
  writeStoredAccounts,
} from "./accountLocalStorage.test.data";

/**
 * Replace the account signature by a placeholder, for the tests on the storage mechanics (cache, locks, entries
 * replaced) that do not check the signature. The signature itself is tested in the "signature" describe block.
 */
const mockAccountSigning = () => {
  jest.spyOn(DecryptPrivateKeyService, "decryptArmoredKey").mockImplementation(async () => ({}));
  jest.spyOn(SignMessageService, "signMessage").mockImplementation(async () => defaultAccountSignature());
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe("AccountLocalStorage", () => {
  describe("AccountLocalStorage::get", () => {
    it("Should return undefined if nothing stored in the storage", async () => {
      expect.assertions(1);
      const result = await AccountLocalStorage.get();
      expect(result).toEqual([]);
    });

    it("Should return content stored in the local storage", async () => {
      const accounts = [defaultAccountDto()];
      browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });
      expect.assertions(1);
      const result = await AccountLocalStorage.get();
      expect(result).toEqual(accounts);
    });
  });

  describe("AccountLocalStorage::cache", () => {
    beforeEach(() => {
      mockAccountSigning();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("Should read the local storage only once", async () => {
      expect.assertions(3);
      const accounts = [defaultAccountDto()];
      await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });
      jest.spyOn(browser.storage.local, "get");
      const result = await AccountLocalStorage.get();
      const result2 = await AccountLocalStorage.getActiveAccount();
      expect(result).toEqual(accounts);
      expect(result2).toEqual(accounts[0]);
      expect(browser.storage.local.get).toHaveBeenCalledTimes(1);
    });

    it("Should update the cache after a write", async () => {
      expect.assertions(2);
      const accountRecovery = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.get();
      await AccountLocalStorage.add(accountRecovery);
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      await AccountLocalStorage.deleteByUserIdAndType(accountRecovery.userId, accountRecovery.type);
      jest.spyOn(browser.storage.local, "get");
      const result = await AccountLocalStorage.get();
      expect(result).toEqual([
        { ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN), signature: defaultAccountSignature() },
      ]);
      expect(browser.storage.local.get).not.toHaveBeenCalled();
    });

    it("Should not update the cache if the write fails", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.get();
      jest.spyOn(browser.storage.local, "set").mockImplementationOnce(() => Promise.reject(new Error("update error")));
      await expect(AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase)).rejects.toThrow(
        "update error",
      );
      expect(await AccountLocalStorage.get()).toEqual([]);
    });

    it("Should not update the cache if the update of the active account fails", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const updatedAccount = new AccountEntity(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
      updatedAccount.firstName = "Grace";
      jest.spyOn(browser.storage.local, "set").mockImplementationOnce(() => Promise.reject(new Error("update error")));
      await expect(AccountLocalStorage.updateActiveAccount(updatedAccount, pgpKeys.ada.passphrase)).rejects.toThrow(
        "update error",
      );
      expect(await AccountLocalStorage.getActiveAccount()).toEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        signature: defaultAccountSignature(),
      });
    });
  });

  describe("AccountLocalStorage::getActiveAccount", () => {
    it("Should return undefined if nothing stored in the storage", async () => {
      expect.assertions(1);
      const result = await AccountLocalStorage.getActiveAccount();
      expect(result).toBeUndefined();
    });

    it("Should return content stored in the local storage", async () => {
      const accounts = [defaultAccountDto(), defaultAccountAccountRecoveryDto()];
      browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });
      expect.assertions(1);
      const result = await AccountLocalStorage.getActiveAccount();
      expect(result).toEqual(accounts[0]);
    });
  });

  describe("AccountLocalStorage::getAndVerifyActiveAccount", () => {
    /**
     * Expect the verification of the stored active account to fail with the given error.
     * @param {Function|string} error The expected error class or message
     * @returns {Promise<void>}
     */
    const expectVerificationError = (error) =>
      expect(AccountLocalStorage.getAndVerifyActiveAccount()).rejects.toThrow(error);

    it("Should return the signed account stored in the runtime cache", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should return the signed account stored in the local storage", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const accountDto = await AccountLocalStorage.getAndVerifyActiveAccount();
      expect(accountDto).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        signature: expect.any(String),
      });
      expect(accountDto.signature).toMatch(/^-----BEGIN PGP SIGNATURE-----/);
    });

    it("Should return undefined if no active account is stored", async () => {
      expect.assertions(1);
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toBeUndefined();
    });

    it("Should return undefined if only an account recovery account is stored, which is not signed", async () => {
      expect.assertions(1);
      await AccountLocalStorage.add(new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto()));
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toBeUndefined();
    });

    it.each([
      { scenario: "missing", signature: undefined, error: "The signature should be of type string." },
      { scenario: "null", signature: null, error: "The signature should be of type string." },
      { scenario: "not a string", signature: 42, error: "The signature should be of type string." },
      { scenario: "empty", signature: "", error: "The signature should be a valid openpgp signature." },
      {
        scenario: "not an armored signature",
        signature: defaultAccountSignature(),
        error: "The signature should be a valid openpgp signature.",
      },
    ])("Should throw if the signature is $scenario", async ({ signature, error }) => {
      expect.assertions(1);
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      await writeStoredAccounts([signature === undefined ? accountDto : { ...accountDto, signature }]);
      await expectVerificationError(error);
    });

    it.each([
      { property: "server_public_armored_key", value: pgpKeys.admin.public },
      { property: "domain", value: "https://attacker.passbolt.local" },
      { property: "first_name", value: "Mallory" },
    ])("Should throw if the signed property $property changed", async ({ property, value }) => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      await writeStoredAccounts([{ ...storedAccountDto, [property]: value }]);
      await expectVerificationError("Signed digest did not match");
    });

    it("Should throw if the account was signed with another key", async () => {
      expect.assertions(1);
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      await writeStoredAccounts([await signAccountDto(accountDto, pgpKeys.admin.private, pgpKeys.admin.passphrase)]);
      await expectVerificationError("Could not find signing key with key ID");
    });

    it("Should throw if the account was re-signed with another key carrying its public key", async () => {
      expect.assertions(2);
      // The attacker swaps the server key and the public key, and signs with their own key: the stored public key now
      // matches the signature, only the private key of the account does not.
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      const tamperedAccountDto = {
        ...accountDto,
        server_public_armored_key: pgpKeys.admin.public,
        user_public_armored_key: pgpKeys.admin.public,
      };
      const signedTamperedAccountDto = await signAccountDto(
        tamperedAccountDto,
        pgpKeys.admin.private,
        pgpKeys.admin.passphrase,
      );
      await writeStoredAccounts([signedTamperedAccountDto]);
      // The signature alone verifies with the stored public key: only the fingerprint check catches it.
      expect(await verifyStoredAccountSignature(signedTamperedAccountDto)).toBe(true);
      await expectVerificationError("The account public key does not match its private key.");
    });

    it.each(["user_private_armored_key", "user_public_armored_key"])(
      "Should throw if the account %s cannot be read",
      async (property) => {
        expect.assertions(1);
        const account = new AccountEntity(defaultAccountDto());
        await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
        const storedAccountDto = await AccountLocalStorage.getActiveAccount();
        await writeStoredAccounts([{ ...storedAccountDto, [property]: "not a key" }]);
        await expectVerificationError("The key should be a valid openpgp armored key string.");
      },
    );
  });

  describe("AccountLocalStorage::getAccountByUserIdAndType", () => {
    it("Should return the target account stored in the local storage", async () => {
      const targetAccount = defaultAccountDto();
      const accountWithSameUserId = defaultAccountDto({ type: AccountEntity.TYPE_ACCOUNT_RECOVERY });
      const accountWithSameType = defaultAccountDto({ user_id: "7f077753-0835-4054-92ee-556660ea04f0" });
      const accounts = [targetAccount, accountWithSameUserId, accountWithSameType];
      browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });

      expect.assertions(1);
      const result = await AccountLocalStorage.getAccountByUserIdAndType(targetAccount.user_id, targetAccount.type);
      expect(result).toEqual(targetAccount);
    });

    it("Should return nothing if the target account is not found in the local storage", async () => {
      const targetAccount = defaultAccountDto();
      const accountWithSameUserId = defaultAccountDto({ type: AccountEntity.TYPE_ACCOUNT_RECOVERY });
      const accountWithSameType = defaultAccountDto({ user_id: "7f077753-0835-4054-92ee-556660ea04f0" });
      const accounts = [targetAccount, accountWithSameUserId, accountWithSameType];
      browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });

      expect.assertions(1);
      const result = await AccountLocalStorage.getAccountByUserIdAndType(uuidv4(), uuidv4());
      expect(result).toBeUndefined();
    });
  });

  describe("AccountLocalStorage::add", () => {
    it("Should add an account in the local storage", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.add(account);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toEqual(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
    });

    /**
     * Async test function to add an account in the local storage.
     * It will be useful to test concurrency access/
     * @param {AccountEntity} account The account to add.
     * @returns {Promise<void>}
     */
    const addFn = async (account) => {
      let resolver;
      const promise = new Promise((resolve) => (resolver = resolve));
      await AccountLocalStorage.add(account);
      resolver();
      return promise;
    };

    it("Should run in sequence", async () => {
      const sampleSize = 500;
      const accountsToAdd = [];

      expect.assertions(2);
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(defaultAccountDto());
        accountsToAdd.push(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
        await addFn(account);
      }
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accountsToAdd).toHaveLength(sampleSize);
      expect(accounts).toEqual(accountsToAdd);
    });

    it("Should run in concurrency", async () => {
      const sampleSize = 500;
      const promises = [];
      const accountsToAdd = [];

      expect.assertions(2);
      await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: [] });
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(defaultAccountDto());
        accountsToAdd.push(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
        promises.push(addFn(account));
      }

      await Promise.all(promises);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(sampleSize);
      expect(accounts).toEqual(accountsToAdd);
    });
  });

  describe("AccountLocalStorage::addActiveAccount", () => {
    beforeEach(() => {
      mockAccountSigning();
    });

    it("Should add an account type Account in the local storage, with its signature next to it", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toEqual({
        ...account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS),
        signature: defaultAccountSignature(),
      });
    });

    it("Should not add an account if the type is not Account in the local storage", async () => {
      expect.assertions(1);
      const account = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      await expect(AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase)).rejects.toThrow(TypeError);
    });

    /**
     * Async test function to add an account in the local storage.
     * It will be useful to test concurrency access/
     * @param {AccountEntity} account The account to add.
     * @returns {Promise<void>}
     */
    const addFn = async (account) => {
      let resolver;
      const promise = new Promise((resolve) => (resolver = resolve));
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      resolver();
      return promise;
    };

    it("Should run in sequence", async () => {
      const sampleSize = 500;
      const accountsToAdd = [];

      expect.assertions(3);
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(defaultAccountDto());
        accountsToAdd.push({
          ...account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS),
          signature: defaultAccountSignature(),
        });
        await addFn(account);
      }
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accountsToAdd).toHaveLength(sampleSize);
      expect(accounts).toHaveLength(1);
      expect(accounts).toEqual([accountsToAdd[499]]);
    });

    it("Should run in concurrency", async () => {
      const sampleSize = 500;
      const promises = [];
      const accountsToAdd = [];

      expect.assertions(2);
      await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: [] });
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(defaultAccountDto());
        accountsToAdd.push(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
        promises.push(addFn(account));
      }

      await Promise.all(promises);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accountsToAdd).toHaveLength(sampleSize);
      expect(accounts).toHaveLength(1);
    });
  });

  describe("AccountLocalStorage::updateActiveAccount", () => {
    beforeEach(() => {
      mockAccountSigning();
    });

    it("Should replace the active account having the same account id and keep the other accounts", async () => {
      expect.assertions(1);
      const accountRecovery = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.add(accountRecovery);
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const updatedAccount = new AccountEntity({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        server_public_armored_key: pgpKeys.ada.public,
      });
      await AccountLocalStorage.updateActiveAccount(updatedAccount, pgpKeys.ada.passphrase);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toEqual([
        accountRecovery.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        {
          ...updatedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
          signature: defaultAccountSignature(),
        },
      ]);
    });

    it("Should only replace the account having the same account id", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      const otherDomainAccount = new AccountEntity(
        defaultAccountDto({ user_id: account.userId, domain: "https://other.passbolt.local" }),
      );
      await AccountLocalStorage.add(otherDomainAccount);
      await AccountLocalStorage.add(account);
      const updatedAccount = new AccountEntity({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        server_public_armored_key: pgpKeys.ada.public,
      });
      await AccountLocalStorage.updateActiveAccount(updatedAccount, pgpKeys.ada.passphrase);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toEqual([
        otherDomainAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        { ...updatedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN), signature: defaultAccountSignature() },
      ]);
    });

    it("Should log an error and not update the local storage if no active account is stored", async () => {
      expect.assertions(2);
      jest.spyOn(console, "error").mockImplementationOnce(jest.fn());
      const accountRecovery = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      await AccountLocalStorage.add(accountRecovery);
      await AccountLocalStorage.updateActiveAccount(new AccountEntity(defaultAccountDto()), pgpKeys.ada.passphrase);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(console.error).toHaveBeenCalledWith(
        new Error("The account to update is not stored as the active account"),
      );
      expect(accounts).toEqual([accountRecovery.toDto(AccountLocalStorage.DEFAULT_CONTAIN)]);
    });

    it("Should log an error and not overwrite the active account if it was replaced by another account", async () => {
      expect.assertions(2);
      jest.spyOn(console, "error").mockImplementationOnce(jest.fn());
      const replacedAccount = new AccountEntity(defaultAccountDto());
      const newAccount = new AccountEntity(defaultAccountDto({ user_id: uuidv4() }));
      await AccountLocalStorage.addActiveAccount(newAccount, pgpKeys.ada.passphrase);
      await AccountLocalStorage.updateActiveAccount(replacedAccount, pgpKeys.ada.passphrase);
      expect(console.error).toHaveBeenCalledWith(
        new Error("The account to update is not stored as the active account"),
      );
      expect(await AccountLocalStorage.getActiveAccount()).toEqual({
        ...newAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        signature: defaultAccountSignature(),
      });
    });

    it("Should throw an error if the account is not an AccountEntity", async () => {
      expect.assertions(1);
      const accountRecovery = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
      await expect(AccountLocalStorage.updateActiveAccount(accountRecovery, pgpKeys.ada.passphrase)).rejects.toThrow(
        TypeError,
      );
    });
  });

  describe("AccountLocalStorage::signature", () => {
    it("Should store a signature of the stored entry made with the account private key", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto.signature).toMatch(/^-----BEGIN PGP SIGNATURE-----/);
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should sign the account dto as it is stored, with its private key and security token", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const storedAccountDto = { ...(await AccountLocalStorage.getActiveAccount()) };
      delete storedAccountDto.signature;
      expect(storedAccountDto).toStrictEqual(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
    });

    it("Should store a new signature when the active account is updated", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const updatedAccount = new AccountEntity(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
      updatedAccount.firstName = "Grace";
      await AccountLocalStorage.updateActiveAccount(updatedAccount, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto.first_name).toStrictEqual("Grace");
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should store a signature that does not verify once a signed property changes", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = { ...(await AccountLocalStorage.getActiveAccount()) };
      storedAccountDto.server_public_armored_key = pgpKeys.admin.public;
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(false);
    });

    it("Should store a signature that does not verify with another key", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(await verifyStoredAccountSignature(storedAccountDto, pgpKeys.admin.public)).toBe(false);
    });

    it("Should not add the active account if the passphrase does not decrypt its private key", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await expect(AccountLocalStorage.addActiveAccount(account, "wrong passphrase")).rejects.toThrow(
        InvalidMasterPasswordError,
      );
      expect(await AccountLocalStorage.get()).toEqual([]);
    });

    it("Should not update the active account if the passphrase does not decrypt its private key", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      const updatedAccount = new AccountEntity(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
      updatedAccount.firstName = "Grace";
      await expect(AccountLocalStorage.updateActiveAccount(updatedAccount, "wrong passphrase")).rejects.toThrow(
        InvalidMasterPasswordError,
      );
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
    });
  });

  describe("AccountLocalStorage::deleteByUserIdAndType", () => {
    /**
     * Async test function to delete an account in the local storage.
     * It will be useful to test concurrency access/
     * @param {AccountEntity} account The account to delete.
     * @returns {Promise<void>}
     */
    const deleteFn = async (account) => {
      let resolver;
      const promise = new Promise((resolve) => (resolver = resolve));
      await AccountLocalStorage.deleteByUserIdAndType(account.userId, account.type);
      resolver();
      return promise;
    };

    it("Should delete all the account having the given user_id and type from the local storage", async () => {
      expect.assertions(1);
      await AccountLocalStorage.deleteByUserIdAndType(uuidv4(), AccountEntity.TYPE_ACCOUNT);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toEqual([]);
    });

    it("Should run against a not yet defined local storage", async () => {
      expect.assertions(1);

      // Not yet defined local storage
      await AccountLocalStorage.deleteByUserIdAndType(uuidv4(), AccountEntity.TYPE_ACCOUNT);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toEqual([]);
    });

    it("Should run against an empty local storage", async () => {
      expect.assertions(1);

      // Empty local storage.
      await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: [] });
      await AccountLocalStorage.deleteByUserIdAndType(uuidv4(), AccountEntity.TYPE_ACCOUNT);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(0);
    });

    it("Should run in sequence", async () => {
      const sampleSize = 500;
      const accountsToDelete = [];

      // Initialize the local storage with X accounts;
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(
          defaultAccountDto({
            user_id: uuidv4(),
          }),
        );
        accountsToDelete.push(account);
        await AccountLocalStorage.add(account);
      }

      // expect.assertions(3 + sampleSize);
      expect(accountsToDelete).toHaveLength(sampleSize);
      let { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(sampleSize);

      for (let i = 0; i < sampleSize; i++) {
        await deleteFn(accountsToDelete[i]);
        ({ accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]));
        const expectedAccountDeleted = accounts.find(
          (accountLocalStorage) => accountLocalStorage.user_id === accountsToDelete[i].userId,
        );
        expect(expectedAccountDeleted).toBeUndefined();
        expect(accounts).toHaveLength(sampleSize - i - 1);
      }

      ({ accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]));
      expect(accounts).toHaveLength(0);
    });

    it("Should run in concurrency", async () => {
      const sampleSize = 500;
      const promises = [];
      const accountsToDelete = [];

      // Initialize the local storage with X accounts;
      for (let i = 0; i < sampleSize; i++) {
        const account = new AccountEntity(defaultAccountDto());
        accountsToDelete.push(account);
        await AccountLocalStorage.add(account);
      }

      // expect.assertions(3 + sampleSize);
      expect(accountsToDelete).toHaveLength(sampleSize);
      let { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(sampleSize);

      for (let i = 0; i < sampleSize; i++) {
        promises.push(deleteFn(accountsToDelete[i]));
      }

      await Promise.all(promises);
      ({ accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]));
      expect(accounts).toHaveLength(0);
    });
  });
});
