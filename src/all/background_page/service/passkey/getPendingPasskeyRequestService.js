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
 * Gives what QuickAccess and the in-form menu show of the passkey requests waiting for the user.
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
      return { rp_id: rpId, passkeys: GetPendingPasskeyRequestService.toPasskeyChoices(pendingRequest.passkeys) };
    }

    const names = CreatePasskeyResourceService.getNames(options, rpId);
    return {
      rp_id: rpId,
      name: names.name,
      user_name: names.username,
      user_display_name: names.displayName,
    };
  }

  /**
   * Get the passkeys an in-form field offers: those of the conditional request held for the tab.
   * @param {number} tabId The id of the tab.
   * @param {string} fieldType The type of the field: "username", "password" or "otp".
   * @param {boolean} [isPasskeyField=false] Whether the autocomplete of the field asks for a passkey.
   * @returns {{requestId: (string|null), passkeys: Array<{id: string, name: string, username: string}>}} The id of the
   *   held request, null when there is none, and its passkeys.
   */
  getHeldChoicesForField(tabId, fieldType, isPasskeyField = false) {
    const heldRequest = PendingPasskeyRequestService.findHeldForField(tabId, fieldType, isPasskeyField);
    if (!heldRequest) {
      return { requestId: null, passkeys: [] };
    }

    return {
      requestId: heldRequest.requestId,
      passkeys: GetPendingPasskeyRequestService.toPasskeyChoices(heldRequest.pendingRequest.passkeys),
    };
  }

  /**
   * Map the passkeys of a get request to the choices shown to the user.
   * @param {ResourcesCollection} passkeys The passkeys.
   * @returns {Array<{id: string, name: string, username: string}>}
   * @private
   */
  static toPasskeyChoices(passkeys) {
    return passkeys.items.map((resource) => ({
      id: resource.id,
      name: resource.metadata.name,
      username: resource.metadata.username,
    }));
  }
}

export default GetPendingPasskeyRequestService;
