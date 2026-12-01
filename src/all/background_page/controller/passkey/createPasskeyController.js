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
import { PASSKEY_CEREMONY_CREATE } from "passbolt-styleguide/src/shared/constants/passkey.const";
import { assertString } from "../../utils/assertions";
import i18n from "../../sdk/i18n";
import VerifyOrTrustMetadataKeyService from "../../service/metadata/verifyOrTrustMetadataKeyService";
import CreatePasskeyService from "../../service/passkey/createPasskeyService";
import PasskeyUserVerificationService from "../../service/passkey/passkeyUserVerificationService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import ProgressService from "../../service/progress/progressService";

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
    this.progressService = new ProgressService(this.worker, i18n.t("Creating resource"));
    this.createPasskeyService = new CreatePasskeyService(account, apiClientOptions, this.progressService);
    this.passkeyUserVerificationService = new PasskeyUserVerificationService(account, apiClientOptions);
    this.verifyOrTrustMetadataKeyService = new VerifyOrTrustMetadataKeyService(worker, account, apiClientOptions);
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
   * Get the passphrase and trust the metadata key in QuickAccess, then register the passkey and answer the site.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<void>}
   * @throws {Error} If the request id is not a uuid, the name not a string, the request is no longer pending, or the
   *   passkey could not be registered.
   */
  async exec(pendingRequestId, name) {
    assertUuid(pendingRequestId);
    assertString(name);
    const { options, rpId } = PendingPasskeyRequestService.get(pendingRequestId).preparedRequest;
    const { passphrase, userVerified } = await this.passkeyUserVerificationService.getPassphrase(
      this.worker,
      options.userVerification,
      rpId,
      PASSKEY_CEREMONY_CREATE,
    );
    await this.verifyOrTrustMetadataKeyService.verifyTrustedOrTrustNewMetadataKey(passphrase);

    return this.createPasskeyService.create(pendingRequestId, userVerified, passphrase, name);
  }
}

export default CreatePasskeyController;
