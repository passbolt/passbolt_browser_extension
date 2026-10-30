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
import PendingPasskeyCreateService from "../../service/passkey/pendingPasskeyCreateService";
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";

/**
 * Give QuickAccess what it shows of a create request waiting for the user.
 */
class GetPasskeyCreateRequestController {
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
   * Get the site and account of the request, with the names the passkey will be saved with. The names are written by
   * the site: QuickAccess shows them as plain text, after the rp id passbolt verified.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {Promise<{rp_id: string, name: string, user_name: string, user_display_name: string}>}
   */
  async exec(pendingRequestId) {
    assertUuid(pendingRequestId);
    const { options, rpId } = PendingPasskeyCreateService.get(pendingRequestId);
    const names = CreatePasskeyResourceService.getNames(options, rpId);
    return {
      rp_id: rpId,
      name: names.name,
      user_name: names.username,
      user_display_name: names.displayName,
    };
  }
}

export default GetPasskeyCreateRequestController;
