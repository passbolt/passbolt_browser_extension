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
  readStoredAccountMetadata,
  signAccountDto,
  storeActiveAccount,
  verifyStoredAccountSignature,
  writeStoredAccountMetadata,
  writeStoredAccounts,
} from "./accountLocalStorage.test.data";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";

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
      expect(result).toEqual([account.toDto(AccountLocalStorage.DEFAULT_CONTAIN)]);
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
      expect(await AccountLocalStorage.getActiveAccount()).toEqual(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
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
    // eslint-disable-next-line no-unused-vars -- used by the assertions commented out below
    const expectVerificationError = (error) =>
      expect(AccountLocalStorage.getAndVerifyActiveAccount()).rejects.toThrow(error);

    it("Should return the signed account stored in the runtime cache", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(storedAccountDto);
    });

    it("Should verify an account whose property was set after the entity was built", async () => {
      expect.assertions(1);
      // A property set after the entity is built is added last to its dto, while an entity built from the stored dto
      // orders it as its schema: the signed text must not depend on that order.
      const accountDto = defaultAccountDto();
      delete accountDto.user_key_fingerprint;
      const account = new AccountEntity(accountDto);
      account.set("user_key_fingerprint", pgpKeys.ada.fingerprint);
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const verifiedAccountDto = await AccountLocalStorage.getAndVerifyActiveAccount();
      expect(verifiedAccountDto.user_key_fingerprint).toStrictEqual(pgpKeys.ada.fingerprint);
    });

    it("Should verify the account read from the local storage with its keys in another order", async () => {
      expect.assertions(1);
      // Chrome returns the stored objects with their keys sorted, not in the order they were written.
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      const reorderedAccountDto = Object.fromEntries(Object.entries(storedAccountDto).reverse());
      await writeStoredAccounts([reorderedAccountDto]);
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(reorderedAccountDto);
    });

    it("Should return the signed account stored in the local storage", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      const accountDto = await AccountLocalStorage.getAndVerifyActiveAccount();
      expect(accountDto).toStrictEqual(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
      expect((await readStoredAccountMetadata(accountDto)).signature).toMatch(/^-----BEGIN PGP SIGNATURE-----/);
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

    it("Should return unverified account if the account metadata is missing", async () => {
      expect.assertions(1);
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      await writeStoredAccounts([accountDto]);
      // Should throw an error when verification will be mandatory
      //await expectVerificationError(EntityValidationError);
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(accountDto);
    });

    it.each([
      { scenario: "missing", signature: undefined, error: "The signature should be of type string." },
      { scenario: "null", signature: null, error: EntityValidationError },
      { scenario: "not a string", signature: 42, error: EntityValidationError },
      { scenario: "empty", signature: "", error: EntityValidationError },
      {
        scenario: "not an armored signature",
        signature: defaultAccountSignature(),
        error: "The signature should be a valid openpgp signature.",
      },
    ])(
      "Should return unverified account if the signature in the account metadata is $scenario",
      // eslint-disable-next-line no-unused-vars
      async ({ signature, error }) => {
        expect.assertions(1);
        const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
        await writeStoredAccounts([accountDto]);
        await writeStoredAccountMetadata(accountDto, signature);
        // Should throw an error when verification will be mandatory
        //await expectVerificationError(error);
        expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(accountDto);
      },
    );

    it.each([
      { property: "server_public_armored_key", value: pgpKeys.admin.public, error: "Signed digest did not match" },
      { property: "first_name", value: "Mallory", error: "Signed digest did not match" },
      // The domain is part of the account id: the account no longer finds its metadata.
      { property: "domain", value: "https://attacker.passbolt.local", error: EntityValidationError },
    ])(
      "Should return unverified account if the signed property $property changed",
      // eslint-disable-next-line no-unused-vars
      async ({ property, value, error }) => {
        expect.assertions(1);
        const account = new AccountEntity(defaultAccountDto());
        await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
        const storedAccountDto = await AccountLocalStorage.getActiveAccount();
        const accountUpdatedDto = { ...storedAccountDto, [property]: value };
        await writeStoredAccounts([accountUpdatedDto]);
        // Should throw an error when verification will be mandatory
        //await expectVerificationError(error);
        expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(accountUpdatedDto);
      },
    );

    it("Should return unverified account if the account was signed with another key", async () => {
      expect.assertions(1);
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      await writeStoredAccounts([accountDto]);
      await writeStoredAccountMetadata(
        accountDto,
        await signAccountDto(accountDto, pgpKeys.admin.private, pgpKeys.admin.passphrase),
      );
      // Should throw an error when verification will be mandatory
      //await expectVerificationError("Could not find signing key with key ID");
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(accountDto);
    });

    it("Should return unverified account if the account was re-signed with another key carrying its public key", async () => {
      expect.assertions(2);
      // The attacker swaps the server key and the public key, and signs with their own key: the stored public key now
      // matches the signature, only the private key of the account does not.
      const accountDto = new AccountEntity(defaultAccountDto()).toDto(AccountLocalStorage.DEFAULT_CONTAIN);
      const tamperedAccountDto = {
        ...accountDto,
        server_public_armored_key: pgpKeys.admin.public,
        user_public_armored_key: pgpKeys.admin.public,
      };
      const signature = await signAccountDto(tamperedAccountDto, pgpKeys.admin.private, pgpKeys.admin.passphrase);
      await writeStoredAccounts([tamperedAccountDto]);
      await writeStoredAccountMetadata(tamperedAccountDto, signature);
      // The signature alone verifies with the stored public key: only the fingerprint check catches it.
      expect(await verifyStoredAccountSignature(tamperedAccountDto)).toBe(true);
      // Should throw an error when verification will be mandatory
      //await expectVerificationError("The account public key does not match its private key.");
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(tamperedAccountDto);
    });

    it.each(["user_private_armored_key", "user_public_armored_key"])(
      "Should return unverified account if the account %s cannot be read",
      async (property) => {
        expect.assertions(1);
        const account = new AccountEntity(defaultAccountDto());
        await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
        const storedAccountDto = await AccountLocalStorage.getActiveAccount();
        const updatedAccountDto = { ...storedAccountDto, [property]: "not a key" };
        await writeStoredAccounts([updatedAccountDto]);
        // Should throw an error when verification will be mandatory
        //await expectVerificationError("The key should be a valid openpgp armored key string.");
        expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(updatedAccountDto);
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

    it("Should add an account type Account in the local storage, with its signature in its metadata", async () => {
      expect.assertions(4);
      const account = new AccountEntity(defaultAccountDto());
      jest.spyOn(browser.storage.local, "set");
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const { accounts } = await browser.storage.local.get([AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]);
      expect(accounts).toHaveLength(1);
      expect(accounts[0]).toStrictEqual(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
      const metadataKey = AccountLocalStorage.ACCOUNTS_METADATA_LOCAL_STORAGE_KEY;
      const { [metadataKey]: accountsMetadata } = await browser.storage.local.get([metadataKey]);
      expect(accountsMetadata).toStrictEqual({
        [account.id]: { last_updated: expect.any(String), signature: defaultAccountSignature() },
      });
      // Expect the account and its metadata to be written in a single call.
      expect(browser.storage.local.set).toHaveBeenCalledTimes(1);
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
        accountsToAdd.push(account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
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
        updatedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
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
        updatedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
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
      expect(await AccountLocalStorage.getActiveAccount()).toEqual(
        newAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
      );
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
      expect((await readStoredAccountMetadata(storedAccountDto)).signature).toMatch(/^-----BEGIN PGP SIGNATURE-----/);
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should sign the account dto as it is stored, with its private key and security token", async () => {
      expect.assertions(1);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      AccountLocalStorage.flushCache();
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(
        account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
      );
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

    it("Should replace the metadata of the active account when it is updated", async () => {
      expect.assertions(3);
      const account = new AccountEntity(defaultAccountDto());
      await AccountLocalStorage.addActiveAccount(account, pgpKeys.ada.passphrase);
      const metadataBeforeUpdate = await readStoredAccountMetadata(account.toDto());
      const updatedAccount = new AccountEntity(account.toDto(AccountEntity.ALL_CONTAIN_OPTIONS));
      updatedAccount.firstName = "Grace";
      jest.spyOn(browser.storage.local, "set");
      await AccountLocalStorage.updateActiveAccount(updatedAccount, pgpKeys.ada.passphrase);
      const metadataAfterUpdate = await readStoredAccountMetadata(updatedAccount.toDto());
      expect(metadataAfterUpdate.signature).not.toStrictEqual(metadataBeforeUpdate.signature);
      expect(await verifyStoredAccountSignature(await AccountLocalStorage.getActiveAccount())).toBe(true);
      // Expect the account and its metadata to be written in a single call.
      expect(browser.storage.local.set).toHaveBeenCalledTimes(1);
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

    it("Should keep the metadata of the active account when deleting another account type of the same user", async () => {
      expect.assertions(2);
      const accountDto = await storeActiveAccount(new AccountEntity(defaultAccountDto()));
      const accountRecovery = new AccountAccountRecoveryEntity(
        defaultAccountAccountRecoveryDto({ user_id: accountDto.user_id, domain: accountDto.domain }),
      );
      await AccountLocalStorage.add(accountRecovery);
      await AccountLocalStorage.deleteByUserIdAndType(accountRecovery.userId, accountRecovery.type);
      expect(await readStoredAccountMetadata(accountDto)).toBeDefined();
      expect(await AccountLocalStorage.getAndVerifyActiveAccount()).toStrictEqual(accountDto);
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
