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
 * @since         5.19.0
 */

/** The WebCrypto parameters of an ES256 key: ECDSA on P-256. */
export const ES256_KEY_ALGORITHM = Object.freeze({ name: "ECDSA", namedCurve: "P-256" });

/**
 * Generates the ES256 key pair of a new passkey.
 */
class GeneratePasskeyKeyPairService {
  /**
   * Generate an ES256 key pair, and export it.
   * @returns {Promise<{privateKey: Uint8Array, publicKey: Uint8Array, rawPublicKey: Uint8Array}>} The private key in
   *   PKCS#8, and the public key in SubjectPublicKeyInfo and as its uncompressed point.
   */
  static async generate() {
    const keyPair = await crypto.subtle.generateKey(ES256_KEY_ALGORITHM, true, ["sign"]);
    return {
      privateKey: new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)),
      publicKey: new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey)),
      rawPublicKey: new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey)),
    };
  }
}

export default GeneratePasskeyKeyPairService;
