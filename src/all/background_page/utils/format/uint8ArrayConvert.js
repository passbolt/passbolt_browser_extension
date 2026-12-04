/*
 * This code is based on the OpenPGP.js library, licensed under the LGPL License.
 * https://github.com/openpgpjs/openpgpjs
 *
 * Copyright (c) OpenPGP.js Authors
 *
 * Modifications made by Passbolt SA.
 * - Regroup transformation methods into dedicated utility.
 *
 * @url https://github.com/openpgpjs/openpgpjs/blob/main/src/util.js
 */

/**
 * The class to convert Uint8Array.
 */
class Uint8ArrayConvert {
  /**
   * Convert a hex string to an array of 8-bit integers
   * @param {String} hex - A hex string to convert
   * @returns {Uint8Array} An array of 8-bit integers.
   */
  static fromHex(hex) {
    const result = new Uint8Array(hex.length >> 1);
    for (let k = 0; k < hex.length >> 1; k++) {
      result[k] = parseInt(hex.substr(k << 1, 2), 16);
    }
    return result;
  }

  /**
   * Convert an array of 8-bit integers to a hex string
   * @param {Uint8Array} bytes - Array of 8-bit integers to convert
   * @returns {String} Hexadecimal representation of the array.
   */
  static toHex(bytes) {
    const result = [];
    const length = bytes.length;
    let index = 0;
    let character;
    while (index < length) {
      character = bytes[index++].toString(16);
      while (character.length < 2) {
        character = `0${character}`;
      }
      result.push(`${character}`);
    }
    return result.join("").toUpperCase();
  }

  /**
   * Concatenate arrays of 8-bit integers
   * @param {Array<Uint8Array>} parts - The arrays to concatenate, in order.
   * @returns {Uint8Array} The concatenated array.
   */
  static concat(parts) {
    const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }

  /**
   * Whether two arrays of 8-bit integers are equal
   * @param {Uint8Array} bytesA - The first array.
   * @param {Uint8Array} bytesB - The second array.
   * @returns {boolean}
   */
  static areEqual(bytesA, bytesB) {
    return bytesA.length === bytesB.length && bytesA.every((byte, index) => byte === bytesB[index]);
  }
}

export default Uint8ArrayConvert;
