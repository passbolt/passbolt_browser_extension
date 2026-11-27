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
import AbstractAccountEntity from "../../model/entity/account/abstractAccountEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { generateAccountId } from "../../utils/accountId";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import SignMessageService from "../crypto/signMessageService";
import VerifyMessageService from "../crypto/verifyMessageSign";
import CompareGpgKeyService from "../crypto/compareGpgKeyService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";

const ACCOUNTS_LOCAL_STORAGE_KEY = "accounts";

class AccountLocalStorage {
  /**
   * Runtime cached accounts.
   * @type {Array<object>|null}
   * @private
   */
  static _runtimeCachedData = null;

  /**
   * Get the accounts stored in the local storage.
   *
   * @throws {Error} if operation failed
   * @return {Promise} results object, containing every object in keys that was found in the storage area.
   * If storage is not set, undefined will be returned.
   */
  static async get() {
    if (AccountLocalStorage._runtimeCachedData === null) {
      const { accounts } = await browser.storage.local.get([ACCOUNTS_LOCAL_STORAGE_KEY]);
      AccountLocalStorage._runtimeCachedData = accounts || [];
    }
    return AccountLocalStorage._runtimeCachedData;
  }

  /**
   * Set the accounts in the local storage and in the runtime cache.
   * @param {Array<object>} accounts The accounts dtos.
   * @return {Promise<void>}
   * @private
   */
  static async _set(accounts) {
    await browser.storage.local.set({ [ACCOUNTS_LOCAL_STORAGE_KEY]: accounts });
    AccountLocalStorage._runtimeCachedData = accounts;
  }

  /**
   * Flush the runtime cache. The local storage is left untouched.
   * @return {void}
   */
  static flushCache() {
    AccountLocalStorage._runtimeCachedData = null;
  }

  /**
   * Get the active accounts stored in the local storage.
   * @return {Promise<object>} account dto object with type Account.
   */
  static async getActiveAccount() {
    const accounts = await AccountLocalStorage.get();
    // Return first type Account as active account (TODO: should be updated when multi-Account)
    return accounts.find((item) => item.type === AccountEntity.TYPE_ACCOUNT);
  }

  /**
   * Get the active account after verifying it was not altered.
   *
   * @return {Promise<object|undefined>} The active account dto with its signature, undefined if none is stored
   * @throws {Error} If the signature is missing or does not verify the stored data and public key doesn't match private key
   */
  static async getAndVerifyActiveAccount() {
    const accountDto = await AccountLocalStorage.getActiveAccount();
    if (!accountDto) {
      return;
    }
    const { signature: armoredSignature, ...signedAccountDto } = accountDto;
    const signature = await OpenpgpAssertion.readSignatureOrFail(armoredSignature);
    const publicKey = await OpenpgpAssertion.readKeyOrFail(signedAccountDto.user_public_armored_key);
    const privateKey = await OpenpgpAssertion.readKeyOrFail(signedAccountDto.user_private_armored_key);

    // The public key must belong to private key otherwise an attacker could re-sign the account with their own key.
    if (!(await CompareGpgKeyService.areKeysTheSame(publicKey, privateKey))) {
      throw new Error("The account public key does not match its private key.");
    }
    const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(signedAccountDto));
    await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, [publicKey]);
    return accountDto;
  }

  /**
   * Get an account from the local storage by user_id
   *
   * @param {string} userId The user id
   * @param {string} type The account type
   * @return {object} account dto object
   */
  static async getAccountByUserIdAndType(userId, type) {
    const accounts = await AccountLocalStorage.get();
    return accounts.find((item) => item.user_id === userId && item.type === type);
  }

  /**
   * Add an account in the local storage
   * @param {AbstractAccountEntity} accountEntity
   */
  static async add(accountEntity) {
    if (!(accountEntity instanceof AbstractAccountEntity)) {
      throw new TypeError("AccountLocalStorage::add expects an AccountEntity");
    }

    await navigator.locks.request(ACCOUNTS_LOCAL_STORAGE_KEY, async () => {
      const accounts = await AccountLocalStorage.get();
      // Build a new array to not alter the cache if the write fails
      await AccountLocalStorage._set([...accounts, accountEntity.toDto(AccountLocalStorage.DEFAULT_CONTAIN)]);
    });
  }

  /**
   * Sign and add an active account in the local storage, its detached signature stored next to it.
   * @param {AccountEntity} accountEntity The account
   * @param {string} passphrase The passphrase of the account private key
   * @returns {Promise<void>}
   * @throws {TypeError} If the account is not an AccountEntity
   * @throws {InvalidMasterPasswordError} If passphrase is invalid
   */
  static async addActiveAccount(accountEntity, passphrase) {
    if (!(accountEntity instanceof AccountEntity)) {
      throw new TypeError("AccountLocalStorage::addActiveAccount expects an AccountEntity");
    }
    const signedAccountDto = await AccountLocalStorage._signAccount(accountEntity, passphrase);

    await navigator.locks.request(ACCOUNTS_LOCAL_STORAGE_KEY, async () => {
      const accounts = await AccountLocalStorage.get();
      // Accounts filtered to remove all type Account to keep only one active account (TODO: should be remove when multi-Account)
      const filteredAccounts = accounts.filter((item) => item.type !== AccountEntity.TYPE_ACCOUNT);
      filteredAccounts.push(signedAccountDto);
      await AccountLocalStorage._set(filteredAccounts);
    });
  }

  /**
   * Sign and update the active account of the given user in the local storage, its detached signature stored next to it.
   * @param {AccountEntity} accountEntity The updated account
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   * @throws {TypeError} If the account is not an AccountEntity
   * @throws {InvalidMasterPasswordError} If passphrase is invalid
   */
  static async updateActiveAccount(accountEntity, passphrase) {
    if (!(accountEntity instanceof AccountEntity)) {
      throw new TypeError("AccountLocalStorage::updateActiveAccount expects an AccountEntity");
    }
    const signedAccountDto = await AccountLocalStorage._signAccount(accountEntity, passphrase);

    return navigator.locks.request(ACCOUNTS_LOCAL_STORAGE_KEY, async () => {
      const accounts = await AccountLocalStorage.get();
      const index = accounts.findIndex(
        (item) =>
          item.type === AccountEntity.TYPE_ACCOUNT && generateAccountId(item.domain, item.user_id) === accountEntity.id,
      );
      if (index === -1) {
        console.error(new Error("The account to update is not stored as the active account"));
        return;
      }
      // Build a new array to not alter the cache if the write fails
      const updatedAccounts = [...accounts];
      updatedAccounts[index] = signedAccountDto;
      await AccountLocalStorage._set(updatedAccounts);
    });
  }

  /**
   * Build the account entry: the account dto with its detached signature appended.
   *
   * @param {AccountEntity} accountEntity The account
   * @param {string} passphrase The passphrase of the account private key
   * @returns {Promise<object>} The account dto with its signature
   * @throws {InvalidMasterPasswordError} If the passphrase does not decrypt the account private key
   * @private
   */
  static async _signAccount(accountEntity, passphrase) {
    const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(
      accountEntity.userPrivateArmoredKey,
      passphrase,
    );
    const accountDto = accountEntity.toDto(AccountLocalStorage.DEFAULT_CONTAIN);
    const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(accountDto));
    const signature = await SignMessageService.signMessage(message, [privateKey], true);
    return { ...accountDto, signature };
  }

  /**
   * Delete an account in the local storage by user id and type.
   * @param {string} userId The account user id
   * @param {string} type The account type
   */
  static async deleteByUserIdAndType(userId, type) {
    await navigator.locks.request(ACCOUNTS_LOCAL_STORAGE_KEY, async () => {
      const accounts = await AccountLocalStorage.get();
      if (accounts) {
        const filteredAccounts = accounts.filter((item) => item.user_id !== userId || item.type !== type);
        await AccountLocalStorage._set(filteredAccounts);
      }
    });
  }

  /*
   * =================================================
   * Static methods
   * =================================================
   */
  /**
   * AccountLocalStorage.DEFAULT_CONTAIN
   *
   * @returns {Object}
   * @private
   */
  static get DEFAULT_CONTAIN() {
    return {
      user: true,
      security_token: true,
      authentication_token_token: true,
      account_recovery_request_id: true,
      user_private_armored_key: true,
    };
  }

  /**
   * AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY
   *
   * @returns string
   */
  static get ACCOUNTS_LOCAL_STORAGE_KEY() {
    return ACCOUNTS_LOCAL_STORAGE_KEY;
  }
}

export default AccountLocalStorage;
