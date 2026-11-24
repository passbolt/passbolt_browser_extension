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
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import { assertString } from "../../utils/assertions";
import { PASSKEY_ACTION, PASSKEY_ERROR_NAME } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import i18n from "../../sdk/i18n";
import VerifyOrTrustMetadataKeyService from "../../service/metadata/verifyOrTrustMetadataKeyService";
import CreatePasskeyResourceService from "../../service/passkey/createPasskeyResourceService";
import PasskeyUserVerificationService from "../../service/passkey/passkeyUserVerificationService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import ProgressService from "../../service/progress/progressService";
import { PASSKEY_CEREMONY_CREATE } from "passbolt-styleguide/src/shared/constants/passkey.const";

/**
 * Register a passkey for the site once the user chose to save it in QuickAccess, and answer the site.
 */
class CreatePasskeyController {
  /**
   * @param {Worker} worker The QuickAccess worker.
   * @param {string} requestId uuid
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {AccountEntity} account The user account.
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.passkeyUserVerificationService = new PasskeyUserVerificationService(account, apiClientOptions);
    this.verifyOrTrustMetadataKeyService = new VerifyOrTrustMetadataKeyService(worker, account, apiClientOptions);
    const progressService = new ProgressService(worker, i18n.t("Creating resource"));
    this.createPasskeyResourceService = new CreatePasskeyResourceService(account, apiClientOptions, progressService);
  }

  /**
   * Controller executor.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<void>}
   */
  async _exec(pendingRequestId, name) {
    try {
      await this.exec(pendingRequestId, name);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Register the passkey and answer the site: the registration response, InvalidStateError when the site excludes a
   * passkey the user holds, NotAllowedError when the passkey is or may be saved but the site cannot get it. On any
   * other failure, a cancel included, nothing is saved and the request keeps waiting for another choice.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending or the passkey could not be registered.
   */
  async exec(pendingRequestId, name) {
    assertUuid(pendingRequestId);
    assertString(name);
    const { preparedRequest } = PendingPasskeyRequestService.get(pendingRequestId);
    try {
      const credential = await this.createPasskey(pendingRequestId, preparedRequest, name);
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
   * Register the passkey. The user's choice to save it in QuickAccess is the user presence the authenticator data
   * reports, so nothing here runs before it.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array, origin: string}} preparedRequest
   *   The prepared request.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<object>} The RegistrationResponseJSON.
   * @throws {PasskeyNotRegisteredError} If the passkey is or may be saved but the response could not be built.
   * @private
   */
  async createPasskey(pendingRequestId, preparedRequest, name) {
    const { passphrase, userVerified } = await this.passkeyUserVerificationService.getPassphrase(
      this.worker,
      preparedRequest.options.userVerification,
      preparedRequest.rpId,
      PASSKEY_CEREMONY_CREATE,
    );
    await this.createPasskeyResourceService.assertNotExcluded(preparedRequest, passphrase);
    await this.verifyOrTrustMetadataKeyService.verifyTrustedOrTrustNewMetadataKey(passphrase);
    // The page may have ended the request while the user answered the dialogs: nothing is saved then.
    PendingPasskeyRequestService.get(pendingRequestId);
    const credential = await this.createPasskeyResourceService.create(preparedRequest, userVerified, passphrase, name);
    try {
      return await this.createPasskeyResourceService.buildRegistrationResponse(preparedRequest, credential);
    } catch (error) {
      // The passkey is saved: saving it again would store a second one for the same account.
      console.error(error);
      throw new PasskeyNotRegisteredError();
    }
  }
}

export default CreatePasskeyController;
