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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import { ES256_KEY_ALGORITHM } from "../../utils/webauthn/coseKey";
import PasskeyPrfService from "./passkeyPrfService";

const HMAC_CREDENTIALS_ALGORITHM = "hmac-sha256";

/**
 * Checks a decrypted passkey secret before any of its key material is used: it must belong to the relying party of the
 * metadata and of the request, and hold an ES256 key and hmac-sha256 credentials. Imports its keys as non-extractable
 * keys. The lengths and formats of the fields are checked by the secret entity.
 */
class ValidatePasskeySecretService {
  /**
   * Validate the secret for a request and import its keys.
   * @param {object} secret The decrypted secret.
   * @param {string} metadataRpId The relying party id parsed from the uris of the metadata.
   * @param {string} requestRpId The relying party id of the request.
   * @returns {Promise<{credentialId: Uint8Array, userHandle: Uint8Array, privateKey: CryptoKey,
   *   prfKey: CryptoKey|null}>}
   * @throws {PasskeyCredentialUnavailableError} If the secret is not bound to the metadata and the request, or its
   *   key material cannot be used.
   */
  static async validate(secret, metadataRpId, requestRpId) {
    // The secret decides: metadata paired with another passkey's secret must not get its signatures or prf outputs.
    if (secret.rp_id !== metadataRpId || secret.rp_id !== requestRpId) {
      throw new PasskeyCredentialUnavailableError("The passkey secret is not bound to this relying party.");
    }
    const hmacCredentials = secret.hmac_credentials;
    if (hmacCredentials && hmacCredentials.algorithm !== HMAC_CREDENTIALS_ALGORITHM) {
      throw new PasskeyCredentialUnavailableError("The passkey hmac credentials algorithm is not supported.");
    }
    try {
      return {
        credentialId: Base64UrlConvert.fromBase64Url(secret.credential_id),
        userHandle: Base64UrlConvert.fromBase64Url(secret.user_handle),
        privateKey: await crypto.subtle.importKey(
          "pkcs8",
          Base64UrlConvert.fromBase64Url(secret.private_key),
          ES256_KEY_ALGORITHM,
          false,
          ["sign"],
        ),
        // The prf always uses the secret with user verification (WebAuthn 10.1.4).
        prfKey: hmacCredentials
          ? await PasskeyPrfService.importSecret(Base64UrlConvert.fromBase64Url(hmacCredentials.cred_with_uv))
          : null,
      };
    } catch {
      throw new PasskeyCredentialUnavailableError("The passkey key material cannot be used.");
    }
  }
}

export default ValidatePasskeySecretService;
