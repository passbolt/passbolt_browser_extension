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
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import { COSE_ALGORITHM_ES256 } from "../../utils/webauthn/coseKey";
import ResourceCreateService from "../resource/create/resourceCreateService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PasskeyPrfService from "./passkeyPrfService";
import WebauthnClientService from "./webauthnClientService";

/**
 * Registers a new passkey for a site: stores it as a passkey resource, then builds the answer for the site.
 */
class CreatePasskeyResourceService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {ProgressService} progressService The progress service.
   */
  constructor(account, apiClientOptions, progressService) {
    this.getOrFindPasskeysService = new GetOrFindPasskeysService(account, apiClientOptions);
    this.getOrFindResourceTypesService = new GetOrFindResourceTypesService(account, apiClientOptions);
    this.resourceCreateService = new ResourceCreateService(account, apiClientOptions, progressService);
  }

  /**
   * Get the names a new passkey is saved with, as the user sees them before saving: the default name, the site name or,
   * when the site gives none, its rp id; the user name and display name the site gave, truncated.
   * @param {PasskeyCredentialCreationOptionsEntity} options The options of the page.
   * @param {string} rpId The rp id of the request.
   * @returns {{name: string, username: string, displayName: string}}
   */
  static getNames(options, rpId) {
    return {
      name: PasskeyAuthenticatorService.truncateUserText(options.rpName) || rpId,
      username: PasskeyAuthenticatorService.truncateUserText(options.userName),
      displayName: PasskeyAuthenticatorService.truncateUserText(options.userDisplayName),
    };
  }

  /**
   * Assert none of the credentials the site excludes is a passkey the user can see for this site. Compares the
   * metadata credential ids, so no secret is decrypted.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string}} preparedRequest The prepared request.
   * @param {string} passphrase The user passphrase, to decrypt the metadata when the resources are not cached yet.
   * @returns {Promise<void>}
   * @throws {PasskeyCredentialExcludedError} If the user already holds one of the excluded credentials.
   */
  async assertNotExcluded({ options, rpId }, passphrase) {
    if (options.excludeCredentialIds.length === 0) {
      return;
    }
    const passkeys = await this.getOrFindPasskeysService.getOrFindByRpId(
      rpId,
      options.excludeCredentialIds,
      passphrase,
    );
    if (passkeys.length > 0) {
      throw new PasskeyCredentialExcludedError();
    }
  }

  /**
   * Create the passkey with its PRF secrets and save it in the root folder. The site gets the registration response
   * (see buildRegistrationResponse) only once the passkey is saved, so it never registers a key passbolt does not hold.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, origin: string}} preparedRequest The
   *   prepared request.
   * @param {boolean} userVerified Whether the user verified in this ceremony.
   * @param {string} passphrase The user passphrase.
   * @param {string} name The name the user chose, saved as it is: an empty name stays empty.
   * @returns {Promise<object>} The credential, as PasskeyAuthenticatorService.makeCredential gives it.
   * @throws {PassboltApiFetchError} If the API refused the passkey: nothing was saved.
   * @throws {PasskeyNotRegisteredError} If saving failed otherwise: the passkey may be saved.
   */
  async create({ options, rpId, origin }, userVerified, passphrase, name) {
    const credential = await PasskeyAuthenticatorService.makeCredential({ rpId, userVerified });
    const names = CreatePasskeyResourceService.getNames(options, rpId);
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
    await this.save(resourceDto, secret.toDto(), passphrase);
    return credential;
  }

  /**
   * Save the passkey resource.
   * @param {object} resourceDto The resource dto.
   * @param {object} secretDto The secret dto.
   * @param {string} passphrase The user passphrase.
   * @returns {Promise<void>}
   * @throws {PassboltApiFetchError} If the API refused the passkey: nothing was saved.
   * @throws {PasskeyNotRegisteredError} If saving failed otherwise: the passkey may be saved.
   * @private
   */
  async save(resourceDto, secretDto, passphrase) {
    try {
      await this.resourceCreateService.create(resourceDto, secretDto, passphrase);
    } catch (error) {
      // Only a refusal of the API tells nothing was saved: a lost answer or a later step may follow a saved passkey.
      if (error instanceof PassboltApiFetchError) {
        throw error;
      }
      console.error(error);
      throw new PasskeyNotRegisteredError(
        "The passkey may be saved in passbolt, but the website could not register it.",
      );
    }
  }

  /**
   * Build the registration response of a saved passkey.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, clientDataJson: Uint8Array}} preparedRequest The
   *   prepared request.
   * @param {object} credential The credential create gave.
   * @returns {Promise<object>} The RegistrationResponseJSON.
   */
  async buildRegistrationResponse({ options, clientDataJson }, credential) {
    const prfKey = await PasskeyPrfService.importSecret(credential.hmacCredentials.credWithUv);
    const clientExtensionResults = await WebauthnClientService.getCreateExtensionResults(options, prfKey);
    return WebauthnClientService.buildRegistrationResponse({ credential, clientDataJson, clientExtensionResults });
  }
}

export default CreatePasskeyResourceService;
