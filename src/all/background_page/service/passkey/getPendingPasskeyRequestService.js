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
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";

/**
 * Gives what QuickAccess shows of a passkey request waiting for the user.
 */
class GetPendingPasskeyRequestService {
  /**
   * Get what QuickAccess shows of a pending request: the rp id passbolt verified, plus the names of the passkey to
   * create, or the passkeys the user can pick.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @returns {{rp_id: string, name: string, user_name: string, user_display_name: string}|{rp_id: string,
   *   passkeys: Array<{id: string, name: string, username: string}>}}
   * @throws {Error} If the request is no longer pending.
   */
  get(pendingRequestId) {
    const pendingRequest = PendingPasskeyRequestService.get(pendingRequestId);
    const { requestType, preparedRequest } = pendingRequest;
    const { options, rpId } = preparedRequest;
    if (requestType === "get") {
      return { rp_id: rpId, passkeys: PendingPasskeyRequestService.getPasskeyChoices(pendingRequest) };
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

export default GetPendingPasskeyRequestService;
