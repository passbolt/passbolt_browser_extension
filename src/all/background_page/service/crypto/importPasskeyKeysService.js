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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import EvaluatePasskeyPrfService from "./evaluatePasskeyPrfService";
import { ES256_KEY_ALGORITHM } from "./generatePasskeyKeyPairService";

/**
 * Imports the keys of a passkey secret as non-extractable keys.
 */
class ImportPasskeyKeysService {
  /**
   * Import the ES256 private key of a passkey secret and, if it has one, its prf secret.
   * @param {SecretDataV5PasskeyEntity} secret The validated secret.
   * @returns {Promise<{privateKey: CryptoKey, prfKey: CryptoKey|null}>}
   * @throws {PasskeyCredentialUnavailableError} If its key material cannot be used.
   */
  static async importKeys(secret) {
    const hmacCredentials = secret.hmacCredentials;
    try {
      const privateKey = await crypto.subtle.importKey(
        "pkcs8",
        Base64UrlConvert.fromBase64Url(secret.privateKey),
        ES256_KEY_ALGORITHM,
        false,
        ["sign"],
      );
      // The prf always uses the secret with user verification (WebAuthn 10.1.4).
      const prfKey = hmacCredentials
        ? await EvaluatePasskeyPrfService.importSecret(Base64UrlConvert.fromBase64Url(hmacCredentials.credWithUv))
        : null;
      return { privateKey, prfKey };
    } catch {
      throw new PasskeyCredentialUnavailableError("The passkey key material cannot be used.");
    }
  }
}

export default ImportPasskeyKeysService;
