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
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import BrowserTabService from "../../service/ui/browserTab.service";

/**
 * Give QuickAccess the conditional passkey requests the pages of a tab hold, so it can offer their passkeys.
 */
class GetTabPendingPasskeyRequestsController {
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
   * @param {number|string} [tabId] The id of the tab QuickAccess was opened for.
   * @returns {Promise<void>}
   */
  async _exec(tabId) {
    try {
      const result = await this.exec(tabId);
      this.worker.port.emit(this.requestId, "SUCCESS", result);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Get the conditional requests the top document of the tab holds: the site each is for and the passkeys it offers.
   * @param {number|string} [tabId] The id of the tab QuickAccess was opened for, the active tab when not given.
   * @returns {Promise<Array<{id: string, rp_id: string, passkey_ids: Array<string>}>>}
   */
  async exec(tabId) {
    const tab = tabId ? await BrowserTabService.getById(tabId) : await BrowserTabService.getCurrent();
    if (!tab) {
      return [];
    }
    return PendingPasskeyRequestService.findHeldInTab(tab.id).map(({ requestId, pendingRequest }) => ({
      id: requestId,
      rp_id: pendingRequest.preparedRequest.rpId,
      passkey_ids: pendingRequest.passkeys.items.map((resource) => resource.id),
    }));
  }
}

export default GetTabPendingPasskeyRequestsController;
