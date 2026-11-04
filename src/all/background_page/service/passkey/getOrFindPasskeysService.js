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
import { RESOURCE_TYPE_V5_PASSKEY_SLUG } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeSchemasDefinition";
import { parseRpIdFromUris } from "passbolt-styleguide/src/shared/utils/passkeyRpIdUtils";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import GetOrFindResourcesService from "../resource/getOrFindResourcesService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";

/**
 * Finds the passkeys of a relying party among the resources the user can see, from their metadata only, without
 * decrypting any secret.
 */
class GetOrFindPasskeysService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.getOrFindResourcesService = new GetOrFindResourcesService(account, apiClientOptions);
    this.getOrFindResourceTypesService = new GetOrFindResourceTypesService(account, apiClientOptions);
  }

  /**
   * Get or find the passkeys of a relying party: passkey resources with decrypted metadata, a credential id, and a
   * website that parses to exactly this rp id. A passkey missing any of these is never offered. A non-empty list of
   * credential ids keeps only the passkeys it lists, compared as base64url strings.
   * @param {string} rpId The rp id of the request.
   * @param {Array<Uint8Array>} [credentialIds = []] The credential ids the site lists, none to keep every passkey.
   * @param {string|null} [passphrase = null] The passphrase to decrypt the metadata when the resources are not cached
   *   yet. Marked as optional as it might be available in the passphrase session storage.
   * @returns {Promise<ResourcesCollection>}
   */
  async getOrFindByRpId(rpId, credentialIds = [], passphrase = null) {
    const listedCredentialIds = credentialIds.map((id) => Base64UrlConvert.toBase64Url(id));
    const resources = await this.getOrFindResourcesService.getOrFindAll(passphrase);
    const resourceTypes = await this.getOrFindResourceTypesService.getOrFindAll();
    resourceTypes.filterByPropertyValueIn("slug", [RESOURCE_TYPE_V5_PASSKEY_SLUG]);
    resources.filterByResourceTypes(resourceTypes);
    resources.filterByCallback(
      (resource) =>
        resource.isMetadataDecrypted() &&
        Boolean(resource.metadata.credentialId) &&
        parseRpIdFromUris(resource.metadata.uris) === rpId &&
        (listedCredentialIds.length === 0 || listedCredentialIds.includes(resource.metadata.credentialId)),
    );
    return resources;
  }
}

export default GetOrFindPasskeysService;
