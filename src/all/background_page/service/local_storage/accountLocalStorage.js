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
import LocalStorageMetadataEntity from "../../model/entity/localStorage/localStorageMetadataEntity";
import CanonicalJsonUtils from "../../utils/format/canonicalJson";

const ACCOUNTS_LOCAL_STORAGE_KEY = "accounts";
const ACCOUNTS_METADATA_LOCAL_STORAGE_KEY = "accounts-metadata";

class AccountLocalStorage {
  /**
   * Runtime cached accounts.
   * @type {Array<object>|null}
   * @private
   */
  static _runtimeCachedData = null;

  /**
   * Runtime cached accounts metadata.
   * @type {Object|null} Key: account id, value: metadata dto.
   * @private
   */
  static _runtimeCachedMetadata = null;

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
   * Set the accounts, and optionally the metadata of the active account, in the local storage and in the runtime cache.
   * @param {Array<object>} accounts The accounts dtos.
   * @param {object} [metadata] The accounts metadata replacing the stored ones. Key: account id, value: metadata dto.
   * @return {Promise<void>}
   * @private
   */
  static async _set(accounts, metadata) {
    const data = { [ACCOUNTS_LOCAL_STORAGE_KEY]: accounts };
    if (metadata) {
      data[ACCOUNTS_METADATA_LOCAL_STORAGE_KEY] = metadata;
    }
    await browser.storage.local.set(data);
    AccountLocalStorage._runtimeCachedData = accounts;
    if (metadata) {
      AccountLocalStorage._runtimeCachedMetadata = metadata;
    }
  }

  /**
   * Get the metadata of an account from the local storage.
   * @param {string} accountId The account id.
   * @return {Promise<object|undefined>} The metadata dto, undefined if none is stored.
   */
  static async getMetadata(accountId) {
    if (AccountLocalStorage._runtimeCachedMetadata === null) {
      const { [ACCOUNTS_METADATA_LOCAL_STORAGE_KEY]: metadata } = await browser.storage.local.get([
        ACCOUNTS_METADATA_LOCAL_STORAGE_KEY,
      ]);
      AccountLocalStorage._runtimeCachedMetadata = metadata || {};
    }
    return AccountLocalStorage._runtimeCachedMetadata[accountId];
  }

  /**
   * Flush the runtime cache. The local storage is left untouched.
   * @return {void}
   */
  static flushCache() {
    AccountLocalStorage._runtimeCachedData = null;
    AccountLocalStorage._runtimeCachedMetadata = null;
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
   * Get the active account after verifying it was not altered with the signature stored in its metadata.
   * The stored dto is verified on its canonical JSON (keys sorted), as it is read: the browser storage does not keep
   * the order of the object keys (Chrome returns them sorted), and the signature does not depend on the code reading it.
   *
   * @return {Promise<object|undefined>} The active account dto undefined if none is stored
   * @throws {EntityValidationError} If the account metadata is missing or invalid
   * @throws {Error} If the signature is missing or does not verify the stored account, or if the public key does not
   *   match the private key
   */
  static async getAndVerifyActiveAccount() {
    const accountDto = await AccountLocalStorage.getActiveAccount();
    if (!accountDto) {
      return;
    }
    try {
      const accountId = generateAccountId(accountDto.domain, accountDto.user_id);
      const metadata = new LocalStorageMetadataEntity(await AccountLocalStorage.getMetadata(accountId));
      const signature = await OpenpgpAssertion.readSignatureOrFail(metadata.signature);
      const publicKey = await OpenpgpAssertion.readKeyOrFail(accountDto.user_public_armored_key);
      const privateKey = await OpenpgpAssertion.readKeyOrFail(accountDto.user_private_armored_key);

      // The public key must belong to private key otherwise an attacker could re-sign the account with their own key.
      if (!(await CompareGpgKeyService.areKeysTheSame(publicKey, privateKey))) {
        throw new Error("The account public key does not match its private key.");
      }
      const message = await OpenpgpAssertion.createMessageOrFail(CanonicalJsonUtils.stringify(accountDto));
      await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, [publicKey]);
      return accountDto;
    } catch (error) {
      // If any error happen during verification display in log and return unverified account
      console.warn(error);
      return accountDto;
    }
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
   * Sign and add an active account in the local storage, its detached signature stored in its metadata.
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
    const { accountDto, metadata } = await AccountLocalStorage._signAccount(accountEntity, passphrase);

    await navigator.locks.request(ACCOUNTS_LOCAL_STORAGE_KEY, async () => {
      const accounts = await AccountLocalStorage.get();
      // Accounts filtered to remove all type Account to keep only one active account (TODO: should be remove when multi-Account)
      const filteredAccounts = accounts.filter((item) => item.type !== AccountEntity.TYPE_ACCOUNT);
      filteredAccounts.push(accountDto);
      await AccountLocalStorage._set(filteredAccounts, metadata);
    });
  }

  /**
   * Sign and update the active account of the given user in the local storage, its detached signature stored in its
   * metadata.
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
    const { accountDto, metadata } = await AccountLocalStorage._signAccount(accountEntity, passphrase);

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
      updatedAccounts[index] = accountDto;
      await AccountLocalStorage._set(updatedAccounts, metadata);
    });
  }

  /**
   * Build the account entry: the account dto with its detached signature. The stored dto is signed on its canonical JSON (keys sorted), so the signature does not
   * depend on the order of the keys the browser storage returns.
   *
   * @param {AccountEntity} accountEntity The account
   * @param {string} passphrase The passphrase of the account private key
   * @returns {Promise<{accountDto: object, metadata: object}>} The account dto, and its metadata dto by storage key
   * @throws {InvalidMasterPasswordError} If the passphrase does not decrypt the account private key
   * @private
   */
  static async _signAccount(accountEntity, passphrase) {
    const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(
      accountEntity.userPrivateArmoredKey,
      passphrase,
    );
    const accountDto = accountEntity.toDto(AccountLocalStorage.DEFAULT_CONTAIN);
    const message = await OpenpgpAssertion.createMessageOrFail(CanonicalJsonUtils.stringify(accountDto));
    const signature = await SignMessageService.signMessage(message, [privateKey], true);
    const metadataDto = new LocalStorageMetadataEntity({ last_updated: new Date().toISOString(), signature }).toDto();
    return {
      accountDto,
      metadata: { [accountEntity.id]: metadataDto },
    };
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

  /**
   * AccountLocalStorage.ACCOUNTS_METADATA_LOCAL_STORAGE_KEY
   *
   * @returns string
   */
  static get ACCOUNTS_METADATA_LOCAL_STORAGE_KEY() {
    return ACCOUNTS_METADATA_LOCAL_STORAGE_KEY;
  }
}

export default AccountLocalStorage;
