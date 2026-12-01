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
import AuthenticatorDataBuilder from "../../utils/webauthn/authenticatorDataBuilder";
import CborEncoder from "../../utils/format/cborEncoder";
import CoseKeyEncoder from "../../utils/webauthn/coseKeyEncoder";
import CryptoRandomValuesService from "../crypto/cryptoRandomValuesService";
import GeneratePasskeyKeyPairService from "../crypto/generatePasskeyKeyPairService";
import SignPasskeyAssertionService from "../crypto/signPasskeyAssertionService";
import { PRF_SECRET_LENGTH } from "../crypto/evaluatePasskeyPrfService";

/** 16 random bytes, as WebAuthn requires at least (WebAuthn 4, credential id). */
const CREDENTIAL_ID_LENGTH = 16;

/**
 * The authenticator operations of passbolt (WebAuthn 6.3.2, 6.3.3): ES256 credentials, "none" attestation.
 */
class PasskeyAuthenticatorService {
  /**
   * Create a credential; it is not stored here.
   * @param {object} params
   * @param {string} params.rpId The relying party id.
   * @param {boolean} params.userVerified Whether the user was verified in this ceremony.
   * @returns {Promise<{credentialId: Uint8Array, privateKey: Uint8Array, publicKey: Uint8Array,
   *   hmacCredentials: {credWithUv: Uint8Array, credWithoutUv: Uint8Array}, authenticatorData: Uint8Array,
   *   attestationObject: Uint8Array}>} The private key in PKCS#8, the public key in SubjectPublicKeyInfo.
   */
  static async makeCredential({ rpId, userVerified }) {
    const { keyPair, privateKey, publicKey } = await GeneratePasskeyKeyPairService.generate();
    const credentialId = CryptoRandomValuesService.randomValuesArray(CREDENTIAL_ID_LENGTH);
    const cosePublicKey = await CoseKeyEncoder.encodeEs256PublicKey(keyPair.publicKey);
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
      privateKey,
      publicKey,
      // Both CXF hmac secrets; the prf uses credWithUv only.
      hmacCredentials: {
        credWithUv: CryptoRandomValuesService.randomValuesArray(PRF_SECRET_LENGTH),
        credWithoutUv: CryptoRandomValuesService.randomValuesArray(PRF_SECRET_LENGTH),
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
    const signature = await SignPasskeyAssertionService.sign(privateKey, authenticatorData, clientDataJson);
    return { authenticatorData, signature };
  }
}

export default PasskeyAuthenticatorService;
