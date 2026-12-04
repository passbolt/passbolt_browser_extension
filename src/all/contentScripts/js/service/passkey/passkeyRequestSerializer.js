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
 * @since         5.18.0
 */
import Base64UrlConvert from "../../../../common/format/base64UrlConvert";
import { PASSKEY_MAX_REQUEST_SIZE } from "../../../../common/passkey/passkeyBridgeProtocol";

/** The deepest nesting of objects and arrays a request can have. */
export const MAX_REQUEST_DEPTH = 8;

/**
 * Copies the passkey request the hook posted into plain data the bridge can relay.
 */
class PasskeyRequestSerializer {
  /**
   * Copy the request the hook posted into JSON-safe data, reading it only once: the page wrote it and could change it
   * between two reads. Keeps strings, finite numbers, booleans, null, arrays and plain objects, drops undefined object
   * fields, and turns bytes into { $bytes: "<base64url>" }.
   * @param {*} request The request as the bridge received it.
   * @returns {*} The copy.
   * @throws {Error} If the request holds a value that is not plain data, or is nested too deep or too big.
   */
  static copy(request) {
    const copy = PasskeyRequestSerializer.copyValue(request, 1, { size: 0 });
    // The budget counts values, not their JSON length: a value as short as 0 or [] can be many characters long in JSON.
    if (JSON.stringify(copy).length > PASSKEY_MAX_REQUEST_SIZE) {
      throw new RangeError("The passkey request is too big.");
    }
    return copy;
  }

  /**
   * Copy one value of the request.
   * @param {*} value The value to copy.
   * @param {number} depth The nesting level of the value.
   * @param {{size: number}} budget The size used so far, shared by the whole copy. Every value counts, so an object
   *   referenced many times cannot copy without limit.
   * @returns {*} The copy.
   */
  static copyValue(value, depth, budget) {
    PasskeyRequestSerializer.spend(budget, typeof value === "string" ? value.length + 1 : 1);
    if (value === null || typeof value === "boolean" || typeof value === "string") {
      return value;
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value !== "object") {
      throw new TypeError("The passkey request contains a value that is not plain data.");
    }
    const bytes = PasskeyRequestSerializer.readBytes(value);
    if (bytes) {
      // Counted as their base64url length, as the background counts the JSON form of the request.
      PasskeyRequestSerializer.spend(budget, Math.ceil((bytes.length * 4) / 3));
      return { $bytes: Base64UrlConvert.toBase64Url(bytes) };
    }
    if (depth > MAX_REQUEST_DEPTH) {
      throw new RangeError("The passkey request is nested too deep.");
    }
    if (Array.isArray(value)) {
      const copy = [];
      for (let index = 0; index < value.length; index++) {
        copy.push(PasskeyRequestSerializer.copyValue(value[index], depth + 1, budget));
      }
      return copy;
    }
    if (!PasskeyRequestSerializer.isPlainObject(value)) {
      throw new TypeError("The passkey request contains an object that is not plain data.");
    }
    const copy = {};
    for (const key of Object.keys(value)) {
      // An own "__proto__" key would set the copy's prototype, and "$bytes" would pass for bytes.
      if (key === "__proto__" || key === "$bytes") {
        throw new TypeError("The passkey request contains a reserved key.");
      }
      const field = value[key];
      if (field !== undefined) {
        PasskeyRequestSerializer.spend(budget, key.length);
        copy[key] = PasskeyRequestSerializer.copyValue(field, depth + 1, budget);
      }
    }
    return copy;
  }

  /**
   * Whether the object is a plain object of any realm: its prototype is null or has a null prototype itself.
   * @param {object} object The object to check.
   * @returns {boolean}
   */
  static isPlainObject(object) {
    const prototype = Object.getPrototypeOf(object);
    const isObjectTag = Object.prototype.toString.call(object) === "[object Object]";
    return isObjectTag && (prototype === null || Object.getPrototypeOf(prototype) === null);
  }

  /**
   * Read the value as bytes when it is an ArrayBuffer, a typed array or a DataView. Not instanceof: it fails across
   * realms.
   * @param {object} value The value to read.
   * @returns {Uint8Array|null}
   */
  static readBytes(value) {
    if (ArrayBuffer.isView(value)) {
      return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    if (Object.prototype.toString.call(value) === "[object ArrayBuffer]") {
      return new Uint8Array(value);
    }
    return null;
  }

  /**
   * Count values and characters against the size limit of the request.
   * @param {{size: number}} budget The size used so far.
   * @param {number} amount The amount to add.
   * @throws {RangeError} If the request goes over the limit.
   */
  static spend(budget, amount) {
    budget.size += amount;
    if (budget.size > PASSKEY_MAX_REQUEST_SIZE) {
      throw new RangeError("The passkey request is too big.");
    }
  }
}

export default PasskeyRequestSerializer;
