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
import { PASSKEY_CEREMONY_GET } from "passbolt-styleguide/src/shared/constants/passkey.const";
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import AuthenticateWithPasskeyService from "../../service/passkey/authenticateWithPasskeyService";
import PasskeyUserVerificationService from "../../service/passkey/passkeyUserVerificationService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";

/**
 * Sign the site in with the passkey the user picked in QuickAccess or the in-form menu, and answer the site.
 */
class AuthenticateWithPasskeyController {
  /**
   * @param {Worker} worker The QuickAccess or in-form menu worker.
   * @param {string} requestId uuid
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {AccountEntity} account The user account.
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.authenticateWithPasskeyService = new AuthenticateWithPasskeyService(account, apiClientOptions);
    this.passkeyUserVerificationService = new PasskeyUserVerificationService(account, apiClientOptions);
  }

  /**
   * Controller executor.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {string} resourceId The id of the passkey resource the user picked.
   * @returns {Promise<void>}
   */
  async _exec(pendingRequestId, resourceId) {
    try {
      await this.exec(pendingRequestId, resourceId);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Get the passphrase in QuickAccess or the in-form menu, then sign in with the picked passkey and answer the site.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {string} resourceId The id of the passkey resource the user picked.
   * @returns {Promise<void>}
   * @throws {Error} If an id is not a uuid, the request is no longer pending, or the sign-in fails.
   */
  async exec(pendingRequestId, resourceId) {
    assertUuid(pendingRequestId);
    assertUuid(resourceId);
    const { options, rpId } = PendingPasskeyRequestService.get(pendingRequestId).preparedRequest;
    const { passphrase, userVerified } = await this.passkeyUserVerificationService.getPassphrase(
      this.worker,
      options.userVerification,
      rpId,
      PASSKEY_CEREMONY_GET,
    );
    return this.authenticateWithPasskeyService.authenticate(pendingRequestId, resourceId, passphrase, userVerified);
  }
}

export default AuthenticateWithPasskeyController;
