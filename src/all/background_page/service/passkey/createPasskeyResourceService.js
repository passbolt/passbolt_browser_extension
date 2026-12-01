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
import { RESOURCE_TYPE_V5_PASSKEY_SLUG } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeSchemasDefinition";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import { PASSKEY_HMAC_ALGORITHM } from "passbolt-styleguide/src/shared/constants/passkey.const";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import { COSE_ALGORITHM_ES256 } from "../../utils/webauthn/coseKey";
import ResourceCreateService from "../resource/create/resourceCreateService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";

/**
 * Saves a new passkey as a passkey resource: its secret, and its metadata bound to the secret.
 */
class CreatePasskeyResourceService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {ProgressService} progressService The progress service.
   */
  constructor(account, apiClientOptions, progressService) {
    this.getOrFindResourceTypesService = new GetOrFindResourceTypesService(account, apiClientOptions);
    this.resourceCreateService = new ResourceCreateService(account, apiClientOptions, progressService);
  }

  /**
   * Save a new passkey in the root folder.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, origin: string}} preparedRequest The
   *   prepared request.
   * @param {object} credential The credential, as PasskeyAuthenticatorService.makeCredential gives it.
   * @param {string} passphrase The user passphrase.
   * @param {string} name The name the user chose, saved as it is: an empty name stays empty.
   * @returns {Promise<void>}
   * @throws {PassboltApiFetchError} If the API refused the passkey: nothing was saved, it can be saved again.
   * @throws {PasskeyNotRegisteredError} If the passkey may be saved: saving it again could store a second passkey for
   *   the same account.
   */
  async create({ options, rpId, origin }, credential, passphrase, name) {
    const names = options.getNames(rpId);
    const secret = SecretDataV5PasskeyEntity.createFromDefault({
      username: names.username,
      passkey: {
        rp_id: rpId,
        credential_id: Base64UrlConvert.toBase64Url(credential.credentialId),
        algorithm: COSE_ALGORITHM_ES256,
        private_key: Base64UrlConvert.toBase64Url(credential.privateKey),
        user_display_name: names.displayName,
        hmac_credentials: {
          algorithm: PASSKEY_HMAC_ALGORITHM,
          cred_with_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithUv),
          cred_without_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithoutUv),
        },
      },
    });
    const resourceTypes = await this.getOrFindResourceTypesService.getOrFindAll();
    const resourceTypeId = resourceTypes.getFirstBySlug(RESOURCE_TYPE_V5_PASSKEY_SLUG).id;
    const resourceDto = {
      resource_type_id: resourceTypeId,
      folder_parent_id: null,
      metadata: {
        object_type: ResourceMetadataEntity.METADATA_OBJECT_TYPE,
        resource_type_id: resourceTypeId,
        name,
        username: names.username,
        uris: [origin],
        // The secret binds a passkey to its metadata through these copies of its rp id and credential id.
        passkey: {
          rp_id: secret.rpId,
          credential_id: secret.credentialId,
          user_handle: Base64UrlConvert.toBase64Url(options.userId),
          prf_support: true,
        },
      },
    };

    try {
      await this.resourceCreateService.create(resourceDto, secret.toDto(), passphrase);
    } catch (error) {
      // Only an API error proves nothing was saved.
      if (error instanceof PassboltApiFetchError) {
        throw error;
      }
      console.error(error);
      throw new PasskeyNotRegisteredError();
    }
  }
}

export default CreatePasskeyResourceService;
