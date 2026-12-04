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

const DER_TAG_INTEGER = 0x02;
const DER_TAG_SEQUENCE = 0x30;
/** The length of r and of s in a P-256 signature. */
const P256_INTEGER_LENGTH = 32;

/**
 * Converts ECDSA signatures from the form WebCrypto produces to the one WebAuthn expects.
 */
class EcdsaSignatureFormat {
  /**
   * Convert a P-256 signature from r || s (IEEE P1363, as WebCrypto returns it) to an ASN.1 DER Ecdsa-Sig-Value
   * (RFC 3279), as WebAuthn requires for ES256 (WebAuthn 6.5.5).
   * @param {Uint8Array} signature The 64 bytes r || s.
   * @returns {Uint8Array} The DER signature, 8 to 72 bytes.
   */
  static rawToDer(signature) {
    const r = EcdsaSignatureFormat.encodeInteger(signature.subarray(0, P256_INTEGER_LENGTH));
    const s = EcdsaSignatureFormat.encodeInteger(signature.subarray(P256_INTEGER_LENGTH));
    // At most 2 * 35 bytes: the short form of the length is enough.
    return Uint8ArrayConvert.concat([Uint8Array.of(DER_TAG_SEQUENCE, r.length + s.length), r, s]);
  }

  /**
   * Encode an unsigned big-endian integer as a DER INTEGER: without leading zeros, with one 0x00 when the first byte
   * would otherwise read as negative.
   * @param {Uint8Array} bytes The unsigned integer.
   * @returns {Uint8Array}
   * @private
   */
  static encodeInteger(bytes) {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) {
      start++;
    }
    const value = bytes.subarray(start);
    const padding = value[0] & 0x80 ? Uint8Array.of(0) : new Uint8Array();
    return Uint8ArrayConvert.concat([Uint8Array.of(DER_TAG_INTEGER, padding.length + value.length), padding, value]);
  }
}

export default EcdsaSignatureFormat;
