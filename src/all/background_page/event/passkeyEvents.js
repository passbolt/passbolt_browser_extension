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
import CreatePasskeyController from "../controller/passkey/createPasskeyController";
import AuthenticateWithPasskeyController from "../controller/passkey/authenticateWithPasskeyController";
import GetPendingPasskeyRequestController from "../controller/passkey/getPendingPasskeyRequestController";
import GetTabPendingPasskeyRequestsController from "../controller/passkey/getTabPendingPasskeyRequestsController";

/**
 * Listens to the passkey events of QuickAccess.
 * @param {Worker} worker The QuickAccess worker.
 * @param {ApiClientOptions} apiClientOptions The api client options.
 * @param {AccountEntity} account The user account.
 */
const listen = function (worker, apiClientOptions, account) {
  /*
   * Get the request QuickAccess was opened with.
   *
   * @listens passbolt.passkey.get-pending-request
   * @param requestId {uuid} The request identifier
   * @param pendingRequestId {uuid} The id of the pending request
   */
  worker.port.on("passbolt.passkey.get-pending-request", async (requestId, pendingRequestId) => {
    const controller = new GetPendingPasskeyRequestController(worker, requestId);
    await controller._exec(pendingRequestId);
  });

  /*
   * Get the conditional passkey requests the pages of the tab QuickAccess was opened for hold.
   *
   * @listens passbolt.passkey.get-tab-pending-requests
   * @param requestId {uuid} The request identifier
   * @param tabId {number|string} The id of the tab QuickAccess was opened for, the active tab when not given
   */
  worker.port.on("passbolt.passkey.get-tab-pending-requests", async (requestId, tabId) => {
    const controller = new GetTabPendingPasskeyRequestsController(worker, requestId);
    await controller._exec(tabId);
  });

  /*
   * Save a passkey for the pending create request, the user chose to.
   *
   * @listens passbolt.passkey.create
   * @param requestId {uuid} The request identifier
   * @param pendingRequestId {uuid} The id of the pending create request
   * @param name {string} The name the user chose for the passkey, possibly empty
   */
  worker.port.on("passbolt.passkey.create", async (requestId, pendingRequestId, name) => {
    const controller = new CreatePasskeyController(worker, requestId, apiClientOptions, account);
    await controller._exec(pendingRequestId, name);
  });

  /*
   * Answer the pending get request with the passkey the user picked: the one QuickAccess was opened with, or a
   * conditional request of the page.
   *
   * @listens passbolt.passkey.authenticate
   * @param requestId {uuid} The request identifier
   * @param pendingRequestId {uuid} The id of the pending get request
   * @param resourceId {uuid} The id of the passkey resource the user picked
   */
  worker.port.on("passbolt.passkey.authenticate", async (requestId, pendingRequestId, resourceId) => {
    const controller = new AuthenticateWithPasskeyController(worker, requestId, apiClientOptions, account);
    await controller._exec(pendingRequestId, resourceId);
  });
};

export const PasskeyEvents = { listen };
