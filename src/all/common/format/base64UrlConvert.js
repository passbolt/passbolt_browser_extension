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

const BASE64URL_REGEXP = /^[\w-]*$/;

/**
 * Converts bytes from and to base64url without padding (RFC 4648 section 5), the encoding WebAuthn uses.
 */
class Base64UrlConvert {
  /**
   * Encode bytes in base64url, without padding.
   * @param {Uint8Array} bytes The bytes to encode.
   * @returns {string}
   */
  static toBase64Url(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index++) {
      binary += String.fromCharCode(bytes[index]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  /**
   * Decode a base64url string without padding.
   * @param {string} text The base64url string.
   * @returns {Uint8Array}
   * @throws {TypeError} If the text is not base64url without padding.
   */
  static fromBase64Url(text) {
    // A length of 4n + 1 characters cannot encode whole bytes.
    if (typeof text !== "string" || !BASE64URL_REGEXP.test(text) || text.length % 4 === 1) {
      throw new TypeError("The value should be a base64url string without padding.");
    }
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }
}

export default Base64UrlConvert;
