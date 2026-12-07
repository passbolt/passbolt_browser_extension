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
 * @since         6.0.0
 */
import Log from "../../model/log";
import { assertType } from "../../utils/assertions";
import LocalStorageMetadataEntity from "../../model/entity/localStorage/localStorageMetadataEntity";
import AbstractAccountEntity from "../../model/entity/account/abstractAccountEntity";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import SignMessageService from "../crypto/signMessageService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import VerifyMessageService from "../crypto/verifyMessageSign";

class AbstractLocalStorage {
  /**
   * Runtime cached data.
   * @type {Object} Key: account_id, value: cached data as dto.
   * @private
   */
  static _runtimeCachedData = {};

  /**
   * Runtime cached metadata.
   * @type {Object} Key: account_id, value: cached metadata as dto.
   * @private
   */
  static _runtimeCachedMetadata = {};

  /**
   * Constructor
   * @param account the user account
   */
  constructor(account) {
    if (!account || !(account instanceof AbstractAccountEntity)) {
      throw new TypeError("Parameter `account` should be of type AbstractAccountEntity.");
    }
    this.account = account;
    this.storageMetadataKey = this.getMetadataStorageKey(account);
    this.storageDataKey = this.getDataStorageKey(account);
  }

  /**
   * Get the metadata data storage key.
   * @param {AbstractAccountEntity} account The account to get the key for.
   * @returns {string}
   * @throws {Error} If it cannot retrieve account id.
   */
  getMetadataStorageKey(account) {
    return `${this.key}-metadata-${account.id}`;
  }

  /**
   * Get the data storage key.
   * @param {AbstractAccountEntity} account The account to get the key for.
   * @returns {string}
   * @throws {Error} If it cannot retrieve account id.
   */
  getDataStorageKey(account) {
    return `${this.key}-${account.id}`;
  }

  /**
   * Flush the active session from local storage and runtime cached data.
   * @return {Promise<void>}
   */
  async flush() {
    await browser.storage.local.remove(this.storageMetadataKey);
    await browser.storage.local.remove(this.storageDataKey);
    delete this.constructor._runtimeCachedData[this.storageDataKey];
    delete this.constructor._runtimeCachedMetadata[this.storageMetadataKey];
    Log.write({ level: "debug", message: `${this.key} metadata flushed for (${this.account.id})` });
    Log.write({ level: "debug", message: `${this.key} flushed for (${this.account.id})` });
  }

  /**
   * Get the metadata from the local storage.
   * @return {Promise<object|undefined>}
   */
  async getMetadata() {
    if (!this.constructor._runtimeCachedMetadata[this.storageMetadataKey]) {
      const data = await browser.storage.local.get([this.storageMetadataKey]);
      if (!data[this.storageMetadataKey]) {
        return;
      }
      this.constructor._runtimeCachedMetadata[this.storageMetadataKey] = data[this.storageMetadataKey];
    }

    return this.constructor._runtimeCachedMetadata[this.storageMetadataKey];
  }

  /**
   * Get the data from the local storage.
   * @return {Promise<object|Array|undefined>}
   */
  async getData() {
    if (!this.constructor._runtimeCachedData[this.storageDataKey]) {
      const data = await browser.storage.local.get([this.storageDataKey]);
      if (!data[this.storageDataKey]) {
        return;
      }
      this.constructor._runtimeCachedData[this.storageDataKey] = data[this.storageDataKey];
    }
    return this.constructor._runtimeCachedData[this.storageDataKey];
  }

  /**
   * Get the data from the local storage after verifying its signature with the user public key.
   * @return {Promise<object|Array|undefined>}
   * Return unverified data If the metadata is not valid or the signature is missing or the signature is invalid.
   */
  async getAndVerifyData() {
    // No lock on read: do not read while a write of this storage is in flight, or data and metadata can mismatch.
    const data = await this.getData();
    if (!data) {
      return;
    }
    // Return unverified data if metadata is not valid or the signature is missing or signature is invalid (should be removed to secure data reading)
    try {
      const metadata = new LocalStorageMetadataEntity(await this.getMetadata());
      const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(data));
      const signature = await OpenpgpAssertion.readSignatureOrFail(metadata.signature);
      const verificationKeys = await OpenpgpAssertion.readAllKeysOrFail([this.account.userPublicArmoredKey]);
      await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, verificationKeys);
      return data;
    } catch (error) {
      console.warn(error);
      return data;
    }
  }

  /**
   * Whether the cached data is stale relative to the given login date, i.e. the user logged in more
   * recently than the last time the cache was written. When true, the cache should be refreshed.
   * @param {string} [lastLoggedIn] The active session last login date.
   * @return {Promise<boolean>}
   */
  async isStaleSinceLastLoggedIn(lastLoggedIn) {
    // No login date (e.g. offline session, or never logged in online): cannot decide, keep the cache.
    if (!lastLoggedIn) {
      return false;
    }
    const metadata = await this.getMetadata();
    // Data present but no metadata date: refresh defensively.
    if (!metadata?.last_updated) {
      return true;
    }
    return new Date(lastLoggedIn) > new Date(metadata.last_updated);
  }

  /**
   * Set the data in the local storage and update the metadata.
   * @param {EntityV2|EntityV2Collection} data The data to insert in the local storage.
   * @return {Promise<void>}
   * @throws {TypeError} If parameter settings is not of type entityClass.
   */
  async setData(data) {
    assertType(data, this.entityClass, `Parameter "data" should be of type ${this.entityClass.constructor.name}`);
    await navigator.locks.request(this.storageDataKey, async () => {
      const metadataDto = new LocalStorageMetadataEntity({ last_updated: new Date().toISOString() }).toDto();
      const dataDto = data.toDto(this.constructor.DEFAULT_CONTAIN);
      await this._setBrowserStorage({ [this.storageDataKey]: dataDto, [this.storageMetadataKey]: metadataDto });
      this.constructor._runtimeCachedData[this.storageDataKey] = dataDto;
      this.constructor._runtimeCachedMetadata[this.storageMetadataKey] = metadataDto;
    });
  }

  /**
   * Set the data in the local storage and store its detached signature in the metadata.
   * @param {EntityV2|EntityV2Collection} data The data to insert in the local storage.
   * @param {string} passphrase The user passphrase to decrypt the private key.
   * @return {Promise<void>}
   * @throws {TypeError} If parameter data is not of type entityClass.
   * @throws {InvalidMasterPasswordError} If the passphrase is invalid.
   */
  async setAndSignData(data, passphrase) {
    assertType(data, this.entityClass, `Parameter "data" should be of type ${this.entityClass.constructor.name}`);
    const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(this.account.userPrivateArmoredKey, passphrase);
    const dataDto = data.toDto(this.constructor.DEFAULT_CONTAIN);
    const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(dataDto));
    const signature = await SignMessageService.signMessage(message, [privateKey], true);
    await navigator.locks.request(this.storageDataKey, async () => {
      const metadataDto = new LocalStorageMetadataEntity({ last_updated: new Date().toISOString(), signature }).toDto();
      await this._setBrowserStorage({ [this.storageDataKey]: dataDto, [this.storageMetadataKey]: metadataDto });
      this.constructor._runtimeCachedData[this.storageDataKey] = dataDto;
      this.constructor._runtimeCachedMetadata[this.storageMetadataKey] = metadataDto;
    });
  }

  /**
   * Set the data in the local storage and update the metadata.
   * @param {LocalStorageMetadataEntity} metadata The data to insert in the local storage.
   * @return {Promise<void>}
   * @throws {TypeError} If parameter settings is not of type entityClass.
   */
  async setMetadata(metadata) {
    assertType(
      metadata,
      LocalStorageMetadataEntity,
      "Parameter 'metadata' should be of type LocalStorageMetadataEntity",
    );
    await navigator.locks.request(this.storageMetadataKey, async () => {
      const metadataDto = metadata.toDto(this.constructor.DEFAULT_CONTAIN);
      await this._setBrowserStorage({ [this.storageMetadataKey]: metadataDto });
      this.constructor._runtimeCachedMetadata[this.storageMetadataKey] = metadataDto;
    });
  }

  /**
   * Set the browser storage.
   * @param {object} data The data to store in the local storage.
   * @returns {Promise<void>}
   * @private
   */
  async _setBrowserStorage(data) {
    await browser.storage.local.set(data);
  }

  /**
   * Get the key name
   * @returns {string}
   */
  get key() {
    Log.write({
      level: "debug",
      message: "The local storage should implement key. Default throw an error.",
    });
    throw new Error("The local storage should implement key.");
  }

  /**
   * Get the entity class
   * @returns {Class}
   */
  get entityClass() {
    Log.write({
      level: "debug",
      message: "The local storage should implement entityClass. Default throw an error.",
    });
    throw new Error("The local storage should implement entityClass.");
  }

  /**
   * Get the contain options
   * @return {{}}
   * @constructor
   */
  static get DEFAULT_CONTAIN() {
    return {};
  }
}

export default AbstractLocalStorage;
