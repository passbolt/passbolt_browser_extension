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
import GetPendingPasskeyRequestService from "../../service/passkey/getPendingPasskeyRequestService";

/**
 * Give QuickAccess what it shows of a request waiting for the user.
 */
class GetPendingPasskeyRequestController {
  /**
   * @param {Worker} worker The QuickAccess worker.
   * @param {string} requestId uuid
   */
  constructor(worker, requestId) {
    this.worker = worker;
    this.requestId = requestId;
    this.getPendingPasskeyRequestService = new GetPendingPasskeyRequestService();
  }

  /**
   * Controller executor.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<void>}
   */
  async _exec(pendingRequestId) {
    try {
      const result = await this.exec(pendingRequestId);
      this.worker.port.emit(this.requestId, "SUCCESS", result);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Get what QuickAccess shows of a pending request.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<{rp_id: string, name: string, user_name: string, prf_support: boolean}|{rp_id: string,
   *   passkeys: Array<{id: string, name: string, username: string}>}>}
   * @throws {Error} If the request id is not a uuid, or the request is no longer pending.
   */
  async exec(pendingRequestId) {
    assertUuid(pendingRequestId);
    return this.getPendingPasskeyRequestService.get(pendingRequestId);
  }
}

export default GetPendingPasskeyRequestController;
