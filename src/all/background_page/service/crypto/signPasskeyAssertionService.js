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
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";
import EcdsaSignatureFormat from "../../utils/format/ecdsaSignatureFormat";

/** The WebCrypto parameters of an ES256 signature: ECDSA with SHA-256. */
const ES256_SIGN_ALGORITHM = Object.freeze({ name: "ECDSA", hash: "SHA-256" });

/**
 * Signs the assertions of passkeys.
 */
class SignPasskeyAssertionService {
  /**
   * Sign the authenticator data and the hash of the client data with ES256 (WebAuthn 6.3.3).
   * @param {CryptoKey} privateKey The private key of the passkey.
   * @param {Uint8Array} authenticatorData The authenticator data.
   * @param {Uint8Array} clientDataJson The client data.
   * @returns {Promise<Uint8Array>} The signature, in DER.
   */
  static async sign(privateKey, authenticatorData, clientDataJson) {
    const clientDataHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataJson));
    const signature = await crypto.subtle.sign(
      ES256_SIGN_ALGORITHM,
      privateKey,
      Uint8ArrayConvert.concat([authenticatorData, clientDataHash]),
    );
    return EcdsaSignatureFormat.rawToDer(new Uint8Array(signature));
  }
}

export default SignPasskeyAssertionService;
