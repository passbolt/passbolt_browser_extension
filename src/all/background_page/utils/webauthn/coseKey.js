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
import CborEncoder from "../format/cborEncoder";

/** The COSE algorithm identifier of ES256, ECDSA with P-256 and SHA-256 (RFC 9053). */
export const COSE_ALGORITHM_ES256 = -7;

/** The WebCrypto parameters of an ES256 key. */
export const ES256_KEY_ALGORITHM = Object.freeze({ name: "ECDSA", namedCurve: "P-256" });

// COSE key labels and values (RFC 9052, RFC 9053).
const COSE_KEY_TYPE = 1;
const COSE_KEY_ALGORITHM = 3;
const COSE_EC2_CURVE = -1;
const COSE_EC2_X = -2;
const COSE_EC2_Y = -3;
const COSE_KEY_TYPE_EC2 = 2;
const COSE_CURVE_P256 = 1;

/**
 * Encodes the credential public key of the attested credential data as a COSE_Key.
 */
class CoseKey {
  /**
   * Encode a P-256 public key as an ES256 COSE_Key: kty, alg, crv, x and y, no other parameter (WebAuthn 6.5.1).
   * @param {CryptoKey} publicKey The ECDSA P-256 public key.
   * @returns {Promise<Uint8Array>} The 77 bytes of the COSE_Key.
   */
  static async encodeEs256PublicKey(publicKey) {
    // The uncompressed point: 0x04, then x and y of 32 bytes each.
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
    return CborEncoder.encode(
      new Map([
        [COSE_KEY_TYPE, COSE_KEY_TYPE_EC2],
        [COSE_KEY_ALGORITHM, COSE_ALGORITHM_ES256],
        [COSE_EC2_CURVE, COSE_CURVE_P256],
        [COSE_EC2_X, raw.slice(1, 33)],
        [COSE_EC2_Y, raw.slice(33, 65)],
      ]),
    );
  }
}

export default CoseKey;
