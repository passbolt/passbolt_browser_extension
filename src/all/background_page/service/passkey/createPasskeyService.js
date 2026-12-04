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
import { PASSKEY_ACTION, PASSKEY_ERROR_NAME } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import PublicKeyCredentialJsonBuilder from "../../utils/webauthn/publicKeyCredentialJsonBuilder";
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import WebauthnClientService from "./webauthnClientService";

/**
 * Registers a passkey for the site once the user chose to save it in QuickAccess, and answers the site.
 */
class CreatePasskeyService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {ProgressService} progressService The progress service.
   */
  constructor(account, apiClientOptions, progressService) {
    this.getOrFindPasskeysService = new GetOrFindPasskeysService(account, apiClientOptions);
    this.createPasskeyResourceService = new CreatePasskeyResourceService(account, apiClientOptions, progressService);
  }

  /**
   * Create the passkey and answer the site: the registration response, InvalidStateError on an excluded credential,
   * NotAllowedError when the passkey may be saved but not returned. Other errors leave the request waiting for another
   * choice.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {boolean} userVerified Whether the user entered the passphrase.
   * @param {string} passphrase The user passphrase.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending or the passkey could not be created.
   */
  async create(pendingRequestId, userVerified, passphrase, name) {
    const { preparedRequest } = PendingPasskeyRequestService.get(pendingRequestId);
    try {
      await this.assertNotExcluded(preparedRequest, passphrase);
      // The page may have ended the request during the lookup: nothing is saved for it.
      PendingPasskeyRequestService.get(pendingRequestId);
      const credential = await this.register(preparedRequest, userVerified, passphrase, name);
      PendingPasskeyRequestService.settle(pendingRequestId, {
        success: true,
        result: { action: PASSKEY_ACTION.ANSWER, credential },
      });
    } catch (error) {
      if (error instanceof PasskeyCredentialExcludedError) {
        PendingPasskeyRequestService.settle(pendingRequestId, {
          success: false,
          result: { name: PASSKEY_ERROR_NAME.INVALID_STATE },
        });
      } else if (error instanceof PasskeyNotRegisteredError) {
        PendingPasskeyRequestService.settle(pendingRequestId, {
          success: false,
          result: { name: PASSKEY_ERROR_NAME.NOT_ALLOWED },
        });
      }
      throw error;
    }
  }

  /**
   * Create the credential and save the passkey, then build the registration response: the site only gets it once the
   * passkey is saved.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array, origin: string}} preparedRequest
   *   The prepared request.
   * @param {boolean} userVerified Whether the user entered the passphrase.
   * @param {string} passphrase The user passphrase.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<object>} The RegistrationResponseJSON.
   * @throws {PasskeyNotRegisteredError} If the passkey may be saved but the response could not be built.
   * @private
   */
  async register(preparedRequest, userVerified, passphrase, name) {
    const credential = await PasskeyAuthenticatorService.makeCredential({ rpId: preparedRequest.rpId, userVerified });
    await this.createPasskeyResourceService.create(preparedRequest, credential, passphrase, name);

    try {
      return await CreatePasskeyService.buildRegistrationResponse(preparedRequest, credential);
    } catch (error) {
      console.error(error);
      throw new PasskeyNotRegisteredError();
    }
  }

  /**
   * Assert none of the credentials the site excludes is a passkey the user can see for this site. Compares the
   * metadata credential ids, so no secret is decrypted.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string}} preparedRequest The prepared request.
   * @param {string} passphrase The user passphrase, to decrypt the metadata when the resources are not cached yet.
   * @returns {Promise<void>}
   * @throws {PasskeyCredentialExcludedError} If the user already holds one of the excluded credentials.
   * @private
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
   * Build the registration response of a saved passkey.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, clientDataJson: Uint8Array}} preparedRequest The
   *   prepared request.
   * @param {object} credential The credential, as PasskeyAuthenticatorService.makeCredential gives it.
   * @returns {Promise<object>} The RegistrationResponseJSON.
   * @private
   */
  static async buildRegistrationResponse({ options, clientDataJson }, credential) {
    const prfKey = await EvaluatePasskeyPrfService.importSecret(credential.hmacCredentials.credWithUv);
    const clientExtensionResults = await WebauthnClientService.getCreateExtensionResults(options, prfKey);
    return PublicKeyCredentialJsonBuilder.buildRegistrationResponse({
      credential,
      clientDataJson,
      clientExtensionResults,
    });
  }
}

export default CreatePasskeyService;
