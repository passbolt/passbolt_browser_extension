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
 * @since         5.13.0
 */

import SignMessageService from "../crypto/signMessageService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import { assertString } from "../../utils/assertions";
import LocalStorageMetadataEntity from "../../model/entity/localStorage/localStorageMetadataEntity";
import VerifyMessageService from "../crypto/verifyMessageSign";

/**
 * OPFS JSON Object Store for Browser Extensions (MV3 service-worker safe)
 *
 * - No in-memory cache: safe across service worker terminations.
 * - Per-instance promise queue: serializes mutations within one context.
 * - Web Locks: serializes mutations across contexts (SW + popup + offscreen…)
 *   so two contexts writing the same file can't clobber each other.
 *
 * Works wherever `navigator.storage.getDirectory()` and `navigator.locks` are
 * available — service workers, offscreen documents, popups, options pages.
 */
class OPFSJSONStore {
  /**
   * Constructor
   * @param {string} filename
   */
  constructor(filename = "store.json") {
    this.filename = filename;
    this.metdatadaFilename = `${filename}.metadata`;
    this._lockName = `opfs-json-store:${filename}`;
    this._writeQueue = Promise.resolve();
  }

  /**
   * Get a file handle
   * @param {string} filename
   * @param {boolean} create
   * @return {Promise<FileSystemFileHandle>}
   * @private
   */
  async _getFileHandle(filename, create = true) {
    const root = await navigator.storage.getDirectory();
    return root.getFileHandle(filename, { create });
  }

  /**
   * Read a file as text.
   * @param {string} filename
   * @return {Promise<string|null>} null if the file does not exist.
   * @private
   */
  async _readText(filename) {
    try {
      const handle = await this._getFileHandle(filename, false);
      const file = await handle.getFile();
      return await file.text();
    } catch (err) {
      if (err.name === "NotFoundError") {
        return null;
      }
      throw err;
    }
  }

  /**
   * Write text in a file. createWritable() writes to a swap file which is
   * committed atomically on close().
   * @param {string} filename
   * @param {string} text
   * @return {Promise<void>}
   * @private
   */
  async _writeText(filename, text) {
    const handle = await this._getFileHandle(filename, true);
    const writable = await handle.createWritable();
    try {
      await writable.write(text);
    } finally {
      await writable.close();
    }
  }

  /**
   * Remove a file, ignoring it if it does not exist.
   * @param {string} filename
   * @return {Promise<void>}
   * @private
   */
  async _removeFile(filename) {
    try {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(filename);
    } catch (err) {
      if (err.name !== "NotFoundError") {
        throw err;
      }
    }
  }

  /**
   * Parse the data file content.
   * @param {string|null} text
   * @return {object}
   * @private
   */
  _parse(text) {
    return text ? JSON.parse(text) : {};
  }

  /**
   * Serialize data for the data file.
   * @param {any} data
   * @return {string}
   * @private
   */
  _serialize(data) {
    return JSON.stringify(data);
  }

  /**
   * Run `fn` under an exclusive Web Lock scoped to this file. Any other
   * context (popup, offscreen doc, another SW wake-up) calling this for the
   * same filename will wait its turn.
   * @private
   */
  _withLock(fn) {
    return navigator.locks.request(this._lockName, { mode: "exclusive" }, fn);
  }

  /**
   * Run `fn` under a shared Web Lock scoped to this file.
   * @private
   */
  _withSharedLock(fn) {
    return navigator.locks.request(this._lockName, { mode: "shared" }, fn);
  }

  /**
   * Queue a write operation locally, then run it under the cross-context
   * exclusive lock. A failing operation rejects its own promise but does not
   * poison the queue: the following operations still run.
   * @param {function(): Promise<void>} operation
   * @return {Promise<void>}
   * @private
   */
  _enqueueWrite(operation) {
    const result = this._writeQueue.then(() => this._withLock(operation));
    this._writeQueue = result.catch(() => {});
    return result;
  }

  /**
   * Read-modify-write cycle: queued locally, then run under a cross-context
   * lock. The read happens inside the lock so we always see the latest state.
   * @param {function} mutator
   * @return {Promise<void>}
   * @private
   */
  _mutate(mutator) {
    return this._enqueueWrite(async () => {
      const data = this._parse(await this._readText(this.filename));
      const next = await mutator(data);
      const metadata = new LocalStorageMetadataEntity({
        last_updated: new Date().toISOString(),
      });
      const metadataText = this._serialize(metadata);
      await this._writeText(this.filename, this._serialize(next ?? data));
      await this._writeText(this.metdatadaFilename, metadataText);
    });
  }

  /**
   * Get a value from a key property of the json object
   * @param {string} [key]
   * @return {Promise<Promise<any|{}|{}>>}
   */
  async get(key) {
    // Shared lock: multiple readers across contexts can proceed in parallel,
    // but they'll wait for any in-flight exclusive writer to finish.
    return this._withSharedLock(async () => {
      const data = this._parse(await this._readText(this.filename));
      return key === undefined ? data : data[key];
    });
  }

  /**
   * Set the key with the value
   * @param {string} key
   * @param {any} value
   * @return {Promise<*>}
   */
  async set(key, value) {
    assertString(key);
    return this._mutate((data) => {
      data[key] = value;
    });
  }

  /**
   * Delete a key in the json object
   * @param {string} key
   * @return {Promise<*>}
   */
  async delete(key) {
    return this._mutate((data) => {
      delete data[key];
    });
  }

  /**
   * Remove the data file and its signature file if any.
   * @return {Promise<void>}
   */
  async destroy() {
    return this._enqueueWrite(async () => {
      await this._removeFile(this.signatureFilename);
      await this._removeFile(this.filename);
    });
  }

  /**
   * Sign the data with the private keys and write both the data and its
   * attached signature in armored text format.
   *
   * The signature is computed before anything is written. If the context dies
   * between the two writes, the signature no longer matches the data and
   * verifyAndRead rejects: fail-safe.
   *
   * @param {string} key The key
   * @param {any} value The value
   * @param {Array<openpgp.PrivateKey>} signingKeys The decrypted private keys.
   * @return {Promise<void>}
   * @throws {TypeError} If the key is not a string.
   * @throws {TypeError} If the signing keys is not a decrypted private key.
   */
  async signAndSet(key, value, signingKeys) {
    assertString(key);
    OpenpgpAssertion.assertDecryptedPrivateKeys(signingKeys);
    return this._enqueueWrite(async () => {
      const data = this._parse(await this._readText(this.filename));
      data[key] = value;
      const text = this._serialize(data);
      // Create message
      const message = await OpenpgpAssertion.createMessageOrFail(text);
      // Sign detached
      const armoredSignature = await SignMessageService.signMessage(message, signingKeys, true);
      const metadata = new LocalStorageMetadataEntity({
        last_updated: new Date().toISOString(),
        signature: armoredSignature,
      });
      const metadataText = this._serialize(metadata.toDto());
      // Write data and metadata
      await this._writeText(this.filename, text);
      await this._writeText(this.metdatadaFilename, metadataText);
    });
  }

  /**
   * Verify the signature of the data file, then read it. Data and signature
   * are read under the same lock, so what is returned is exactly what was
   * verified. Only public keys are needed: no passphrase required.
   *
   * @param {string} [key] Return only this property; the whole object if omitted.
   * @param {Array<openpgp.PublicKey>} verificationKeys The user public key(s).
   * @return {Promise<any>}
   * Return unverified data If the metadata is not valid or the signature is missing or the signature is invalid.
   */
  async getAndVerify(key, verificationKeys) {
    assertString(key);
    OpenpgpAssertion.assertPublicKeys(verificationKeys);
    return this._withSharedLock(async () => {
      const text = await this._readText(this.filename);
      if (text == null) {
        return {};
      }
      // Return unverified data if metadata is not valid or the signature is missing or signature is invalid (should be removed to secure data reading)
      try {
        const metadataDto = await this._readText(this.metdatadaFilename);
        const metadataEntity = new LocalStorageMetadataEntity(this._parse(metadataDto));
        // Create message
        const message = await OpenpgpAssertion.createMessageOrFail(text);
        // Read signature
        const signature = await OpenpgpAssertion.readSignatureOrFail(metadataEntity.signature);
        await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, verificationKeys);
        const data = this._parse(text);
        return key === undefined ? data : data[key];
      } catch (error) {
        console.warn(error);
        const data = this._parse(await this._readText(this.filename));
        return key === undefined ? data : data[key];
      }
    });
  }
}

export default OPFSJSONStore;
