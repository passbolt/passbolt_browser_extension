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
import BrowserTabService from "../ui/browserTab.service";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";

/**
 * Gives the conditional passkey requests the top document of a tab holds.
 */
class GetTabPendingPasskeyRequestsService {
  /**
   * Get the conditional requests the top document of the tab holds: the site each is for and the passkeys it offers.
   * @param {number|string} [tabId] The id of the tab, the active tab when not given.
   * @returns {Promise<Array<{id: string, rp_id: string, passkey_ids: Array<string>}>>}
   * @throws {Error} If the tab id is not a number.
   */
  async get(tabId) {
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

export default GetTabPendingPasskeyRequestsService;
