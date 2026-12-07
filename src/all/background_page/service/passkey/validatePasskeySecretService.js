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

/**
 * Checks a decrypted passkey secret before any of its key material is used: it must belong to the passkey of the
 * metadata and to the relying party of the request. The algorithms, lengths and formats of the fields are checked by
 * the secret entity.
 */
class ValidatePasskeySecretService {
  /**
   * Validate the secret for a request, and get the credential id and user handle the response carries.
   * @param {SecretDataV5PasskeyEntity} secret The decrypted secret.
   * @param {ResourceMetadataEntity} metadata The decrypted metadata the user picked.
   * @param {string} requestRpId The relying party id of the request.
   * @returns {{credentialId: Uint8Array, userHandle: Uint8Array}}
   * @throws {TypeError} If the secret is not a SecretDataV5PasskeyEntity or the metadata not a ResourceMetadataEntity.
   * @throws {PasskeyCredentialUnavailableError} If the secret is not bound to the metadata and the request.
   */
  static validate(secret, metadata, requestRpId) {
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

    return {
      credentialId: Base64UrlConvert.fromBase64Url(secret.credentialId),
      // The user handle is not bound: a forged one is refused by the site.
      userHandle: Base64UrlConvert.fromBase64Url(metadata.passkey.userHandle),
    };
  }
}

export default ValidatePasskeySecretService;
