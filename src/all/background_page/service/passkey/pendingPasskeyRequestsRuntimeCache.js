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

/**
 * The passkey requests waiting for the user, by request id. Service-worker lifetime: an entry holds the bridge port
 * and the function settling the answer, which no storage can keep, and both end with the service worker.
 * @type {Map<string, {bridgePort: Port, pendingRequest: object, settle: Function, isHeld: boolean}>}
 * @private
 */
const _pendingByRequestId = new Map();

class PendingPasskeyRequestsRuntimeCache {
  /**
   * Get the entry of a request.
   * @param {string} requestId The request id.
   * @returns {{bridgePort: Port, pendingRequest: object, settle: Function, isHeld: boolean}|undefined}
   */
  static get(requestId) {
    return _pendingByRequestId.get(requestId);
  }

  /**
   * Set the entry of a request.
   * @param {string} requestId The request id.
   * @param {{bridgePort: Port, pendingRequest: object, settle: Function, isHeld: boolean}} entry The entry.
   */
  static set(requestId, entry) {
    _pendingByRequestId.set(requestId, entry);
  }

  /**
   * Drop the entry of a request.
   * @param {string} requestId The request id.
   */
  static delete(requestId) {
    _pendingByRequestId.delete(requestId);
  }

  /**
   * Get every entry, with its request id.
   * @returns {Array<[string, {bridgePort: Port, pendingRequest: object, settle: Function, isHeld: boolean}]>}
   */
  static entries() {
    return [..._pendingByRequestId];
  }

  /**
   * Drop every entry. Intended for tests.
   */
  static flushAll() {
    _pendingByRequestId.clear();
  }
}

export default PendingPasskeyRequestsRuntimeCache;
