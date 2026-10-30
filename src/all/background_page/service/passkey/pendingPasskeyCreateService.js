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
import { v4 as uuidv4 } from "uuid";
import { PASSKEY_STEP_ASIDE_ANSWER, PASSKEY_TAKEN_ANSWER } from "../../../common/passkey/passkeyBridgeProtocol";
import { QuickAccessService } from "../ui/quickAccess.service";
import WorkerService from "../worker/workerService";
import PasskeyBridgePortService from "./passkeyBridgePortService";

/**
 * Holds the create requests passbolt shows in QuickAccess until the user decides. A request lives here only while the
 * bridge port that brought it is open: the bridge keeps the service worker alive meanwhile.
 */
class PendingPasskeyCreateService {
  /**
   * The create requests waiting for the user, by the request id QuickAccess was opened with.
   * @type {Map<string, {bridgePort: Port, preparedRequest: object, settle: Function}>}
   */
  static pendingByRequestId = new Map();

  /**
   * Show the request in QuickAccess and wait for the user. Closing QuickAccess hands the request to the browser.
   * @param {Port} bridgePort The runtime port the bridge opened.
   * @param {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array}} preparedRequest
   *   The request as the policy prepared it.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  static async waitForUser(bridgePort, preparedRequest) {
    const requestId = uuidv4();
    let settle;
    const answer = new Promise((resolve) => {
      settle = resolve;
    });
    let quickAccessPort = null;
    let isEndedByPage = false;
    PendingPasskeyCreateService.pendingByRequestId.set(requestId, { bridgePort, preparedRequest, settle });
    bridgePort.onDisconnect.addListener(() => {
      isEndedByPage = true;
      settle(PASSKEY_STEP_ASIDE_ANSWER);
    });
    try {
      quickAccessPort = await PendingPasskeyCreateService.openQuickAccess(requestId);
      quickAccessPort._port.onDisconnect.addListener(() => settle(PASSKEY_STEP_ASIDE_ANSWER));
      PasskeyBridgePortService.notify(bridgePort, PASSKEY_TAKEN_ANSWER);
      return await answer;
    } finally {
      PendingPasskeyCreateService.pendingByRequestId.delete(requestId);
      if (isEndedByPage && quickAccessPort) {
        PendingPasskeyCreateService.closeQuickAccess(quickAccessPort);
      }
    }
  }

  /**
   * Get a create request waiting for the user.
   * @param {string} requestId The request id QuickAccess was opened with.
   * @returns {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array}}
   * @throws {Error} If no request waits under this id, or its bridge port is no longer the open one of its document:
   *   the page or the user ended it.
   */
  static get(requestId) {
    const pending = PendingPasskeyCreateService.pendingByRequestId.get(requestId);
    if (!pending || !PasskeyBridgePortService.isOpen(pending.bridgePort)) {
      throw new Error("The passkey request is no longer pending.");
    }
    return pending.preparedRequest;
  }

  /**
   * Give the answer of a create request waiting for the user. The first answer wins.
   * @param {string} requestId The request id QuickAccess was opened with.
   * @param {{success: boolean, result: object}} answer The answer for the hook.
   */
  static settle(requestId, answer) {
    PendingPasskeyCreateService.pendingByRequestId.get(requestId)?.settle(answer);
  }

  /**
   * Open QuickAccess on the request and wait for its port: the detached window, or the attached popup on Safari.
   * @param {string} requestId The request id.
   * @returns {Promise<Port>} The QuickAccess port.
   * @private
   */
  static async openQuickAccess(requestId) {
    const queryParameters = [
      { name: "feature", value: "passkey-create" },
      { name: "requestId", value: requestId },
    ];
    if (QuickAccessService.isAttachedModeAvailable()) {
      const workerId = await QuickAccessService.open(queryParameters);
      return QuickAccessService.waitForPort(workerId);
    }
    const quickAccessWindow = await QuickAccessService.openInDetachedMode(queryParameters);
    const tabId = quickAccessWindow.tabs[0].id;
    await WorkerService.waitExists("QuickAccess", tabId);
    const { port } = await WorkerService.get("QuickAccess", tabId);
    return port;
  }

  /**
   * Tell QuickAccess the page ended the request, so it closes: its Save could no longer answer the page.
   * @param {Port} quickAccessPort The QuickAccess port.
   * @private
   */
  static closeQuickAccess(quickAccessPort) {
    // Throws when QuickAccess is already closed.
    try {
      quickAccessPort.emit("passbolt.passkey.create-request-ended");
    } catch {
      // Already closed.
    }
  }
}

export default PendingPasskeyCreateService;
