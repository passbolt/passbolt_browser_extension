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
import CreatePasskeyResourceService from "../../service/passkey/createPasskeyResourceService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";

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
   * Get the site of the request, after the rp id passbolt verified. A create request comes with the account and the
   * names the passkey will be saved with, written by the site: QuickAccess shows them as plain text. A get request comes
   * with the passkeys the user can pick, without their secret.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<{rp_id: string, name: string, user_name: string, user_display_name: string}|{rp_id: string,
   *   passkeys: Array<{id: string, name: string, username: string}>}>}
   */
  async exec(pendingRequestId) {
    assertUuid(pendingRequestId);
    const { requestType, preparedRequest, passkeys } = PendingPasskeyRequestService.get(pendingRequestId);
    const { options, rpId } = preparedRequest;
    if (requestType === "get") {
      return {
        rp_id: rpId,
        passkeys: passkeys.items.map((resource) => ({
          id: resource.id,
          name: resource.metadata.name,
          username: resource.metadata.username,
        })),
      };
    }
    const names = CreatePasskeyResourceService.getNames(options, rpId);
    return {
      rp_id: rpId,
      name: names.name,
      user_name: names.username,
      user_display_name: names.displayName,
    };
  }
}

export default GetPendingPasskeyRequestController;
