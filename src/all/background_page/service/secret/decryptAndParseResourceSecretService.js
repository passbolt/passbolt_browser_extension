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
 * @since         4.3.0
 */

import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import DecryptMessageService from "../crypto/decryptMessageService";
import PlaintextEntity from "../../model/entity/plaintext/plaintextEntity";
import { assertType } from "../../utils/assertions";
import ResourceTypeEntity from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity";
import { SECRET_DATA_OBJECT_TYPE } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataEntity";

class DecryptAndParseResourceSecretService {
  /**
   * Decrypt a resource secret.
   * @param {SecretEntity} secret The secret entity.
   * @param {ResourceTypeEntity} resourceType The resource type of the secret's resource.
   * @param {openpgp.PrivateKey} decryptedPrivateKey the private key.
   * @returns {Promise<PlaintextEntity>}
   * @throws {Error} If the secret is not a valid secretEntity
   */
  static async decryptAndParse(secret, resourceType, decryptedPrivateKey) {
    assertType(resourceType, ResourceTypeEntity);
    const secretMessage = await OpenpgpAssertion.readMessageOrFail(secret.data);
    const decryptedSecretMessage = await DecryptMessageService.decrypt(secretMessage, decryptedPrivateKey);

    return this.parse(decryptedSecretMessage, resourceType);
  }

  /**
   * Parse the secret message as per its resource type secret schema.
   *
   * @param {string} decryptedSecretMessage
   * @param {ResourceTypeEntity} resourceType
   * @returns {Promise<string|PlaintextEntity>}
   * @throws {Error} if the secret message cannot be parsed.
   * @throws {Error} if the resource type does not allow its secret to be displayed.
   * @private
   */
  static async parse(decryptedSecretMessage, resourceType) {
    assertType(resourceType, ResourceTypeEntity);
    DecryptAndParseResourceSecretService.assertSecretMatchesResourceType(decryptedSecretMessage, resourceType);
    // The secret matches its resource type at this point, so the type decides: a passkey secret stays in the background.
    if (!resourceType.canDiscloseSecret()) {
      throw new Error("The secret of this resource type cannot be disclosed.");
    }
    const schema = resourceType.definition.secret;
    if (schema.type === "string") {
      return PlaintextEntity.createFromLegacyPlaintextSecret(decryptedSecretMessage);
    }

    let secretDto;
    try {
      secretDto = JSON.parse(decryptedSecretMessage);
    } catch (error) {
      console.error(error);
      throw new Error("Unable to parse the secret.", { cause: error });
    }

    return new PlaintextEntity(secretDto, { schema });
  }

  /**
   * Assert that a decrypted secret was written for the resource type it is parsed with. The resource type comes
   * unauthenticated from the server, so a relabelled secret (e.g. a passkey) would otherwise be parsed as another type.
   * @param {string} decryptedSecretMessage The decrypted secret.
   * @param {ResourceTypeEntity} resourceType The resource type the secret is parsed with.
   * @throws {Error} If the secret names another resource type, or is a JSON secret under a string type.
   */
  static assertSecretMatchesResourceType(decryptedSecretMessage, resourceType) {
    let secretDto;
    try {
      secretDto = JSON.parse(decryptedSecretMessage);
    } catch {
      return;
    }
    if (secretDto === null || typeof secretDto !== "object" || Array.isArray(secretDto)) {
      return;
    }
    if (typeof secretDto.resource_type_slug !== "undefined" && secretDto.resource_type_slug !== resourceType.slug) {
      throw new Error("The secret does not match its resource type.");
    }
    if (resourceType.isPasswordString() && secretDto.object_type === SECRET_DATA_OBJECT_TYPE) {
      throw new Error("The secret does not match its resource type.");
    }
  }
}

export default DecryptAndParseResourceSecretService;
