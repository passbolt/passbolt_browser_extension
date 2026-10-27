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
import Uint8ArrayConvert from "./uint8ArrayConvert";

const MAJOR_TYPE_UNSIGNED_INTEGER = 0;
const MAJOR_TYPE_NEGATIVE_INTEGER = 1;
const MAJOR_TYPE_BYTE_STRING = 2;
const MAJOR_TYPE_TEXT_STRING = 3;
const MAJOR_TYPE_MAP = 5;

/**
 * Encodes the CBOR (RFC 8949) WebAuthn needs from an authenticator, the COSE public key and the attestation object, in
 * the CTAP2 canonical form: shortest heads, definite lengths, map keys sorted by major type, then length, then bytes.
 * Supports integers, byte strings, text strings and maps.
 */
class CborEncoder {
  /**
   * Encode a value.
   * @param {number|string|Uint8Array|Map} value An integer, a text string, a byte string or a map of such values.
   * @returns {Uint8Array}
   * @throws {TypeError} If the value, or a value it contains, is of another type.
   */
  static encode(value) {
    if (Number.isSafeInteger(value)) {
      return value >= 0
        ? CborEncoder.encodeHead(MAJOR_TYPE_UNSIGNED_INTEGER, value)
        : CborEncoder.encodeHead(MAJOR_TYPE_NEGATIVE_INTEGER, -1 - value);
    }
    if (typeof value === "string") {
      return CborEncoder.encodeBytes(MAJOR_TYPE_TEXT_STRING, new TextEncoder().encode(value));
    }
    if (value instanceof Uint8Array) {
      return CborEncoder.encodeBytes(MAJOR_TYPE_BYTE_STRING, value);
    }
    if (value instanceof Map) {
      return CborEncoder.encodeMap(value);
    }
    throw new TypeError("The value cannot be encoded in CBOR.");
  }

  /**
   * Encode a map with its keys in canonical order.
   * @param {Map} map The map.
   * @returns {Uint8Array}
   * @private
   */
  static encodeMap(map) {
    const entries = [...map].map(([key, value]) => [CborEncoder.encode(key), CborEncoder.encode(value)]);
    entries.sort(([keyA], [keyB]) => CborEncoder.compareKeys(keyA, keyB));
    return Uint8ArrayConvert.concat([CborEncoder.encodeHead(MAJOR_TYPE_MAP, map.size), ...entries.flat()]);
  }

  /**
   * Compare two encoded map keys in the CTAP2 canonical order.
   * @param {Uint8Array} keyA The first encoded key.
   * @param {Uint8Array} keyB The second encoded key.
   * @returns {number} Negative if keyA comes first.
   * @private
   */
  static compareKeys(keyA, keyB) {
    const majorTypeDifference = (keyA[0] >> 5) - (keyB[0] >> 5);
    if (majorTypeDifference !== 0) {
      return majorTypeDifference;
    }
    if (keyA.length !== keyB.length) {
      return keyA.length - keyB.length;
    }
    // The keys of a map are distinct: two of the same length differ in at least one byte.
    const index = keyA.findIndex((byte, position) => byte !== keyB[position]);
    return keyA[index] - keyB[index];
  }

  /**
   * Encode a byte or text string.
   * @param {number} majorType The major type.
   * @param {Uint8Array} bytes The content.
   * @returns {Uint8Array}
   * @private
   */
  static encodeBytes(majorType, bytes) {
    return Uint8ArrayConvert.concat([CborEncoder.encodeHead(majorType, bytes.length), bytes]);
  }

  /**
   * Encode the head of an item: its major type and its argument, in the shortest form.
   * @param {number} majorType The major type.
   * @param {number} argument The integer value or the length.
   * @returns {Uint8Array}
   * @throws {RangeError} If the argument does not fit in 32 bits, more than WebAuthn ever needs.
   * @private
   */
  static encodeHead(majorType, argument) {
    const type = majorType << 5;
    if (argument < 24) {
      return Uint8Array.of(type | argument);
    }
    if (argument <= 0xff) {
      return Uint8Array.of(type | 24, argument);
    }
    if (argument <= 0xffff) {
      return Uint8Array.of(type | 25, argument >> 8, argument & 0xff);
    }
    if (argument <= 0xffffffff) {
      const head = new Uint8Array(5);
      head[0] = type | 26;
      new DataView(head.buffer).setUint32(1, argument);
      return head;
    }
    throw new RangeError("The CBOR argument does not fit in 32 bits.");
  }
}

export default CborEncoder;
