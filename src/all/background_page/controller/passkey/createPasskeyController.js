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
import { PASSKEY_ACTION, PASSKEY_ERROR_NAME } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import i18n from "../../sdk/i18n";
import VerifyOrTrustMetadataKeyService from "../../service/metadata/verifyOrTrustMetadataKeyService";
import CreatePasskeyResourceService from "../../service/passkey/createPasskeyResourceService";
import PendingPasskeyCreateService from "../../service/passkey/pendingPasskeyCreateService";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";
import ProgressService from "../../service/progress/progressService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";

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
    this.getPassphraseService = new GetPassphraseService(account);
    this.verifyOrTrustMetadataKeyService = new VerifyOrTrustMetadataKeyService(worker, account, apiClientOptions);
    const progressService = new ProgressService(worker, i18n.t("Creating resource"));
    this.createPasskeyResourceService = new CreatePasskeyResourceService(account, apiClientOptions, progressService);
  }

  /**
   * Controller executor.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<void>}
   */
  async _exec(pendingRequestId) {
    try {
      await this.exec(pendingRequestId);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Register the passkey and answer the site: the registration response, InvalidStateError when the site excludes a
   * passkey the user holds, NotAllowedError on any other failure.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending or the passkey could not be registered.
   */
  async exec(pendingRequestId) {
    assertUuid(pendingRequestId);
    const preparedRequest = PendingPasskeyCreateService.get(pendingRequestId);
    try {
      const credential = await this.createPasskey(pendingRequestId, preparedRequest);
      PendingPasskeyCreateService.settle(pendingRequestId, {
        success: true,
        result: { action: PASSKEY_ACTION.ANSWER, credential },
      });
    } catch (error) {
      const name =
        error instanceof PasskeyCredentialExcludedError
          ? PASSKEY_ERROR_NAME.INVALID_STATE
          : PASSKEY_ERROR_NAME.NOT_ALLOWED;
      PendingPasskeyCreateService.settle(pendingRequestId, { success: false, result: { name } });
      throw error;
    }
  }

  /**
   * Register the passkey. The user's choice to save it in QuickAccess is the user presence the authenticator data
   * reports, so nothing here runs before it.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array}} preparedRequest
   *   The prepared request.
   * @returns {Promise<object>} The RegistrationResponseJSON.
   * @private
   */
  async createPasskey(pendingRequestId, preparedRequest) {
    const { passphrase, userVerified } = await this.getPassphrase(preparedRequest.options.userVerification);
    await this.createPasskeyResourceService.assertNotExcluded(preparedRequest, passphrase);
    await this.verifyOrTrustMetadataKeyService.verifyTrustedOrTrustNewMetadataKey(passphrase);
    // The page may have ended the request while the user answered the dialogs: nothing is saved then.
    PendingPasskeyCreateService.get(pendingRequestId);
    return this.createPasskeyResourceService.create(preparedRequest, userVerified, passphrase);
  }

  /**
   * Get the passphrase. The user is verified only when they enter it in this ceremony: a site requiring verification
   * always gets the prompt, and a site discouraging it is never told the user verified.
   * @param {string} userVerification "required", "preferred" or "discouraged".
   * @returns {Promise<{passphrase: string, userVerified: boolean}>}
   * @private
   */
  async getPassphrase(userVerification) {
    const storedPassphrase = userVerification === "required" ? null : await PassphraseStorageService.get();
    if (storedPassphrase) {
      return { passphrase: storedPassphrase, userVerified: false };
    }
    const passphrase = await this.getPassphraseService.requestPassphrase(this.worker);
    return { passphrase, userVerified: userVerification !== "discouraged" };
  }
}

export default CreatePasskeyController;
