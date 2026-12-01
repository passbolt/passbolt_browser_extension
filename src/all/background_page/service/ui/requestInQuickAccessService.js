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
import { QuickAccessService } from "./quickAccess.service";
import WorkerService from "../worker/workerService";
import UserAbortsOperationError from "../../error/userAbortsOperationError";

/**
 * Opens QuickAccess on a feature for a background request and waits for the user's answer.
 */
class RequestInQuickAccessService {
  /**
   * Open QuickAccess on a feature and wait for its answer, sent on its port under the request id.
   * @param {string} feature The QuickAccess bootstrap feature.
   * @param {array<{name: string, value: string}>} [parameters] Further query parameters of the feature.
   * @returns {Promise<*>} The answer of the feature.
   * @throws {UserAbortsOperationError} If the user closes QuickAccess before answering.
   */
  static async request(feature, parameters = []) {
    const requestId = uuidv4();
    const port = await RequestInQuickAccessService.open([
      { name: "feature", value: feature },
      { name: "requestId", value: requestId },
      ...parameters,
    ]);
    return RequestInQuickAccessService.listenForAnswer(port, requestId);
  }

  /**
   * Open QuickAccess and get its port. Safari opens the attached popup (a detached window is a full Safari window
   * there); other browsers open a detached window, whose worker is found by its tab.
   * @param {array<{name: string, value: string}>} queryParameters The query parameters of the QuickAccess url.
   * @returns {Promise<Port>}
   */
  static async open(queryParameters) {
    if (QuickAccessService.isAttachedModeAvailable()) {
      const workerId = await QuickAccessService.open(queryParameters);
      return QuickAccessService.waitForPort(workerId);
    }
    const quickAccessWindow = await QuickAccessService.openInDetachedMode(queryParameters);
    const tabId = quickAccessWindow?.tabs?.[0]?.id;
    await WorkerService.waitExists("QuickAccess", tabId);
    const { port } = await WorkerService.get("QuickAccess", tabId);
    return port;
  }

  /**
   * Call back when QuickAccess closes.
   * @param {Port} port The QuickAccess port.
   * @param {Function} callback Called once its port disconnects.
   */
  static onClose(port, callback) {
    port._port.onDisconnect.addListener(callback);
  }

  /**
   * Send an event to QuickAccess, unless it is already closed.
   * @param {Port} port The QuickAccess port.
   * @param {string} event The event.
   */
  static emit(port, event) {
    // Emitting on a closed QuickAccess throws.
    try {
      port.emit(event);
    } catch {
      // Nothing to tell a closed QuickAccess.
    }
  }

  /**
   * Listen for the answer of QuickAccess on its port.
   * @param {Port} port The QuickAccess port.
   * @param {string} requestId The request id.
   * @returns {Promise<*>}
   * @private
   */
  static listenForAnswer(port, requestId) {
    let isResolved = false;
    return new Promise((resolve, reject) => {
      port.on(requestId, (status, requestResult) => {
        isResolved = true;
        if (status === "SUCCESS") {
          resolve(requestResult);
        } else {
          reject(requestResult);
        }
      });
      RequestInQuickAccessService.onClose(port, () => {
        if (!isResolved) {
          isResolved = true;
          reject(new UserAbortsOperationError("The dialog has been closed."));
        }
      });
    });
  }
}

export default RequestInQuickAccessService;
