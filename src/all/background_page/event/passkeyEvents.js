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
import GetPasskeyCreateRequestController from "../controller/passkey/getPasskeyCreateRequestController";

/**
 * Listens to the passkey events of QuickAccess.
 * @param {Worker} worker The QuickAccess worker.
 * @param {ApiClientOptions} apiClientOptions The api client options.
 * @param {AccountEntity} account The user account.
 */
const listen = function (worker, apiClientOptions, account) {
  /*
   * Get the create request QuickAccess was opened with.
   *
   * @listens passbolt.passkey.get-create-request
   * @param requestId {uuid} The request identifier
   * @param pendingRequestId {uuid} The id of the pending create request
   */
  worker.port.on("passbolt.passkey.get-create-request", async (requestId, pendingRequestId) => {
    const controller = new GetPasskeyCreateRequestController(worker, requestId);
    await controller._exec(pendingRequestId);
  });

  /*
   * Save a passkey for the pending create request, the user chose to.
   *
   * @listens passbolt.passkey.create
   * @param requestId {uuid} The request identifier
   * @param pendingRequestId {uuid} The id of the pending create request
   */
  worker.port.on("passbolt.passkey.create", async (requestId, pendingRequestId) => {
    const controller = new CreatePasskeyController(worker, requestId, apiClientOptions, account);
    await controller._exec(pendingRequestId);
  });
};

export const PasskeyEvents = { listen };
