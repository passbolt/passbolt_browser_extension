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
import ResourceMetadataEntity from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import { assertType } from "../../utils/assertions";
import { ES256_KEY_ALGORITHM } from "../crypto/generatePasskeyKeyPairService";
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";

/**
 * Checks a decrypted passkey secret before any of its key material is used: it must belong to the passkey of the
 * metadata and to the relying party of the request. Imports its keys as non-extractable keys. The algorithms, lengths
 * and formats of the fields are checked by the secret entity.
 */
class ValidatePasskeySecretService {
  /**
   * Validate the secret for a request and import its keys.
   * @param {SecretDataV5PasskeyEntity} secret The decrypted secret.
   * @param {ResourceMetadataEntity} metadata The decrypted metadata the user picked the passkey from: metadata fetched
   *   again together with the secret would bind nothing.
   * @param {string} requestRpId The relying party id of the request.
   * @returns {Promise<{credentialId: Uint8Array, userHandle: Uint8Array, privateKey: CryptoKey,
   *   prfKey: CryptoKey|null}>}
   * @throws {TypeError} If the secret is not a SecretDataV5PasskeyEntity or the metadata not a ResourceMetadataEntity.
   * @throws {PasskeyCredentialUnavailableError} If the secret is not bound to the metadata and the request, or its
   *   key material cannot be used.
   */
  static async validate(secret, metadata, requestRpId) {
    assertType(secret, SecretDataV5PasskeyEntity);
    assertType(metadata, ResourceMetadataEntity);
    // A server can deliver one passkey's secret with another resource or forge the metadata username: it must not sign
    // or answer prf for it.
    if (
      secret.rpId !== metadata.passkey?.rpId ||
      secret.rpId !== requestRpId ||
      secret.credentialId !== metadata.passkey.credentialId ||
      secret.username !== metadata.username
    ) {
      throw new PasskeyCredentialUnavailableError("The passkey secret is not bound to the metadata and the request.");
    }
    const hmacCredentials = secret.hmacCredentials;
    try {
      return {
        credentialId: Base64UrlConvert.fromBase64Url(secret.credentialId),
        // The user handle is not bound: a forged one is refused by the site.
        userHandle: Base64UrlConvert.fromBase64Url(metadata.passkey.userHandle),
        privateKey: await crypto.subtle.importKey(
          "pkcs8",
          Base64UrlConvert.fromBase64Url(secret.privateKey),
          ES256_KEY_ALGORITHM,
          false,
          ["sign"],
        ),
        // The prf always uses the secret with user verification (WebAuthn 10.1.4).
        prfKey: hmacCredentials
          ? await EvaluatePasskeyPrfService.importSecret(Base64UrlConvert.fromBase64Url(hmacCredentials.credWithUv))
          : null,
      };
    } catch {
      throw new PasskeyCredentialUnavailableError("The passkey key material cannot be used.");
    }
  }
}

export default ValidatePasskeySecretService;
