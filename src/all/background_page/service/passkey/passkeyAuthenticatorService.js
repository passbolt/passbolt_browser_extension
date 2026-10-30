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
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";
import AuthenticatorDataBuilder from "../../utils/webauthn/authenticatorDataBuilder";
import CborEncoder from "../../utils/format/cborEncoder";
import CoseKey, { ES256_KEY_ALGORITHM } from "../../utils/webauthn/coseKey";
import EcdsaSignatureFormat from "../../utils/format/ecdsaSignatureFormat";
import { PRF_SECRET_LENGTH } from "./passkeyPrfService";

const ES256_SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" };
/** 16 random bytes, as WebAuthn requires at least (WebAuthn 4, credential id). */
const CREDENTIAL_ID_LENGTH = 16;
/** The longest user name and display name passbolt stores, in code points. */
const USER_TEXT_MAX_LENGTH = 255;

/**
 * The authenticator operations of passbolt (WebAuthn 6.3.2, 6.3.3): ES256 credentials, "none" attestation.
 */
class PasskeyAuthenticatorService {
  /**
   * Create a credential. Nothing is stored here: the caller saves the key material before anything is returned to the
   * page, so a site never registers a key passbolt does not hold.
   * @param {object} params
   * @param {string} params.rpId The relying party id.
   * @param {boolean} params.userVerified Whether the user was verified in this ceremony.
   * @returns {Promise<{credentialId: Uint8Array, privateKey: Uint8Array, publicKey: Uint8Array,
   *   hmacCredentials: {credWithUv: Uint8Array, credWithoutUv: Uint8Array}, authenticatorData: Uint8Array,
   *   attestationObject: Uint8Array}>} The private key in PKCS#8, the public key in SubjectPublicKeyInfo.
   */
  static async makeCredential({ rpId, userVerified }) {
    const keyPair = await crypto.subtle.generateKey(ES256_KEY_ALGORITHM, true, ["sign"]);
    const credentialId = crypto.getRandomValues(new Uint8Array(CREDENTIAL_ID_LENGTH));
    const cosePublicKey = await CoseKey.encodeEs256PublicKey(keyPair.publicKey);
    const authenticatorData = await AuthenticatorDataBuilder.build({
      rpId,
      userVerified,
      attestedCredential: { credentialId, cosePublicKey },
    });
    const attestationObject = CborEncoder.encode(
      new Map([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authenticatorData],
      ]),
    );
    return {
      credentialId,
      privateKey: new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey)),
      publicKey: new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey)),
      // Generated for every credential, whether or not the site requests prf; passbolt's prf only uses the secret with
      // user verification, the other one completes the CXF shape.
      hmacCredentials: {
        credWithUv: crypto.getRandomValues(new Uint8Array(PRF_SECRET_LENGTH)),
        credWithoutUv: crypto.getRandomValues(new Uint8Array(PRF_SECRET_LENGTH)),
      },
      authenticatorData,
      attestationObject,
    };
  }

  /**
   * Sign an assertion: authenticator data, then the DER signature over it and the hash of the client data.
   * @param {object} params
   * @param {string} params.rpId The relying party id.
   * @param {Uint8Array} params.clientDataJson The client data.
   * @param {boolean} params.userVerified Whether the user was verified in this ceremony.
   * @param {CryptoKey} params.privateKey The private key of the credential.
   * @returns {Promise<{authenticatorData: Uint8Array, signature: Uint8Array}>}
   */
  static async getAssertion({ rpId, clientDataJson, userVerified, privateKey }) {
    const authenticatorData = await AuthenticatorDataBuilder.build({ rpId, userVerified });
    const clientDataHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataJson));
    const signature = await crypto.subtle.sign(
      ES256_SIGN_ALGORITHM,
      privateKey,
      Uint8ArrayConvert.concat([authenticatorData, clientDataHash]),
    );
    return { authenticatorData, signature: EcdsaSignatureFormat.rawToDer(new Uint8Array(signature)) };
  }

  /**
   * Truncate a user name or display name to what passbolt stores, on a grapheme cluster boundary, so no character
   * loses its accents or emoji parts. WebAuthn lets the authenticator truncate them (WebAuthn 6.4.1.1).
   * @param {string} text The name.
   * @returns {string}
   */
  static truncateUserText(text) {
    if (Array.from(text).length <= USER_TEXT_MAX_LENGTH) {
      return text;
    }
    let truncated = "";
    let codePointsCount = 0;
    for (const { segment } of new Intl.Segmenter().segment(text)) {
      codePointsCount += Array.from(segment).length;
      if (codePointsCount > USER_TEXT_MAX_LENGTH) {
        break;
      }
      truncated += segment;
    }
    return truncated;
  }
}

export default PasskeyAuthenticatorService;
