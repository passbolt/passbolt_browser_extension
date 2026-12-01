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
import InformCallToActionPagemod from "../../pagemod/informCallToActionPagemod";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import RequestInQuickAccessService from "../ui/requestInQuickAccessService";
import WorkerService from "../worker/workerService";
import PasskeyBridgePortService from "./passkeyBridgePortService";

/**
 * Holds the requests passbolt shows to the user until the user decides. A request lives here only while the bridge
 * port that brought it is open: the bridge keeps the service worker alive meanwhile.
 */
class PendingPasskeyRequestService {
  /**
   * The requests waiting for the user, by request id: the one QuickAccess was opened with, or for a conditional
   * request the one the in-form menu and QuickAccess find it by.
   * @type {Map<string, {bridgePort: Port, pendingRequest: object, settle: Function, isHeld: boolean}>}
   */
  static pendingByRequestId = new Map();

  /**
   * Show the request in QuickAccess and wait for the user. Closing QuickAccess hands the request to the browser.
   * @param {Port} bridgePort The runtime port the bridge opened.
   * @param {{requestType: string, preparedRequest: object, passkeys?: ResourcesCollection}} pendingRequest The request
   *   type ("create" or "get"), the request as the policy prepared it, and for a get the passkeys the user can pick.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  static async waitForUser(bridgePort, pendingRequest) {
    // The page may have ended the request while it was prepared: its port would never report the disconnection.
    if (!PasskeyBridgePortService.isOpen(bridgePort)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    let quickAccessPort = null;
    let isEndedByPage = false;
    bridgePort.onDisconnect.addListener(() => {
      isEndedByPage = true;
    });
    const { requestId, settle, answer } = PendingPasskeyRequestService.add(bridgePort, pendingRequest);
    try {
      quickAccessPort = await PendingPasskeyRequestService.openQuickAccess(pendingRequest.requestType, requestId);
      quickAccessPort._port.onDisconnect.addListener(() => settle(PASSKEY_STEP_ASIDE_ANSWER));
      PasskeyBridgePortService.notify(bridgePort, PASSKEY_TAKEN_ANSWER);
      return await answer;
    } finally {
      PendingPasskeyRequestService.pendingByRequestId.delete(requestId);
      if (isEndedByPage && quickAccessPort) {
        PendingPasskeyRequestService.closeQuickAccess(quickAccessPort);
      }
    }
  }

  /**
   * Hold a conditional get until the user picks one of its passkeys, in the in-form menu or in QuickAccess, or the page
   * ends it. Nothing is shown meanwhile: the page runs the browser's own request alongside.
   * @param {Port} bridgePort The runtime port the bridge opened.
   * @param {{requestType: string, preparedRequest: object, passkeys: ResourcesCollection}} pendingRequest The request
   *   type ("get"), the request as the policy prepared it, and the passkeys the user can pick.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  static async hold(bridgePort, pendingRequest) {
    if (!PasskeyBridgePortService.isOpen(bridgePort)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    const { requestId, answer } = PendingPasskeyRequestService.add(bridgePort, pendingRequest, true);
    PendingPasskeyRequestService.notifyInForm(bridgePort);
    try {
      return await answer;
    } finally {
      PendingPasskeyRequestService.pendingByRequestId.delete(requestId);
      PendingPasskeyRequestService.notifyInForm(bridgePort);
    }
  }

  /**
   * Find the conditional requests held for the top document of a tab.
   * @param {number} tabId The tab id.
   * @returns {Array<{requestId: string, pendingRequest: object}>}
   */
  static findHeldInTab(tabId) {
    return [...PendingPasskeyRequestService.pendingByRequestId]
      .filter(
        ([, pending]) =>
          pending.isHeld &&
          pending.bridgePort.sender.tab.id === tabId &&
          PasskeyBridgePortService.isOpen(pending.bridgePort),
      )
      .map(([requestId, pending]) => ({ requestId, pendingRequest: pending.pendingRequest }));
  }

  /**
   * Find the conditional request whose passkeys an in-form field offers: on a username field, or on a field whose
   * autocomplete asks for a passkey, the request held for the top document of the tab.
   * @param {number} tabId The tab id.
   * @param {string} fieldType The type of the in-form field: "username", "password" or "otp".
   * @param {boolean} [isPasskeyField=false] Whether the autocomplete of the field holds the `webauthn` token.
   * @returns {{requestId: string, pendingRequest: object}|null}
   */
  static findHeldForField(tabId, fieldType, isPasskeyField = false) {
    if (fieldType !== "username" && !isPasskeyField) {
      return null;
    }
    return PendingPasskeyRequestService.findHeldInTab(tabId)[0] ?? null;
  }

  /**
   * Get the passkeys an in-form field offers: those of the conditional request held for the tab, as the user picks
   * from them.
   * @param {number} tabId The id of the tab.
   * @param {string} fieldType The type of the field: "username", "password" or "otp".
   * @param {boolean} [isPasskeyField=false] Whether the autocomplete of the field asks for a passkey.
   * @returns {{requestId: (string|null), passkeys: Array<{id: string, name: string, username: string}>}} The id of the
   *   held request, null when there is none, and its passkeys.
   */
  static getHeldChoicesForField(tabId, fieldType, isPasskeyField = false) {
    const heldRequest = PendingPasskeyRequestService.findHeldForField(tabId, fieldType, isPasskeyField);
    if (!heldRequest) {
      return { requestId: null, passkeys: [] };
    }

    return {
      requestId: heldRequest.requestId,
      passkeys: PendingPasskeyRequestService.getPasskeyChoices(heldRequest.pendingRequest),
    };
  }

  /**
   * Count the passkeys an in-form field offers: those of the conditional request held for the tab.
   * @param {number} tabId The id of the tab.
   * @param {string} fieldType The type of the field: "username", "password" or "otp".
   * @param {boolean} [isPasskeyField=false] Whether the autocomplete of the field asks for a passkey.
   * @returns {number}
   */
  static countHeldPasskeysForField(tabId, fieldType, isPasskeyField = false) {
    const heldRequest = PendingPasskeyRequestService.findHeldForField(tabId, fieldType, isPasskeyField);
    return heldRequest?.pendingRequest.passkeys.length ?? 0;
  }

  /**
   * The passkeys a get request offers, as the user picks from them: without their secret.
   * @param {{passkeys: ResourcesCollection}} pendingRequest The get request.
   * @returns {Array<{id: string, name: string, username: string}>}
   */
  static getPasskeyChoices(pendingRequest) {
    return pendingRequest.passkeys.items.map((resource) => ({
      id: resource.id,
      name: resource.metadata.name,
      username: resource.metadata.username,
    }));
  }

  /**
   * Tell the in-form call-to-actions and menu of the tab that a conditional request of its top document came or went,
   * so they show its passkeys or drop them.
   * @param {Port} bridgePort The runtime port the bridge opened.
   * @private
   */
  static notifyInForm(bridgePort) {
    WorkerService.emitOnConnectedWorkersInTab(
      "passbolt.passkey.conditional-request-changed",
      [InformCallToActionPagemod.appName, InformMenuPagemod.appName],
      bridgePort.sender.tab.id,
    ).catch((error) => console.error(error));
  }

  /**
   * Add a request waiting for the user, settled with a step-aside when its bridge port closes.
   * @param {Port} bridgePort The runtime port the bridge opened.
   * @param {object} pendingRequest The request.
   * @param {boolean} [isHeld] Whether it is a conditional request held without any UI.
   * @returns {{requestId: string, settle: Function, answer: Promise<{success: boolean, result: object}>}}
   * @private
   */
  static add(bridgePort, pendingRequest, isHeld = false) {
    const requestId = uuidv4();
    let settle;
    const answer = new Promise((resolve) => {
      settle = resolve;
    });
    PendingPasskeyRequestService.pendingByRequestId.set(requestId, { bridgePort, pendingRequest, settle, isHeld });
    bridgePort.onDisconnect.addListener(() => settle(PASSKEY_STEP_ASIDE_ANSWER));
    return { requestId, settle, answer };
  }

  /**
   * Get a request waiting for the user.
   * @param {string} requestId The request id QuickAccess was opened with.
   * @returns {{requestType: string, preparedRequest: object, passkeys?: ResourcesCollection}}
   * @throws {Error} If no request waits under this id, or its bridge port is no longer the open one of its document:
   *   the page or the user ended it.
   */
  static get(requestId) {
    const pending = PendingPasskeyRequestService.pendingByRequestId.get(requestId);
    if (!pending || !PasskeyBridgePortService.isOpen(pending.bridgePort)) {
      throw new Error("The passkey request is no longer pending.");
    }
    return pending.pendingRequest;
  }

  /**
   * Assert a request still waits for the user.
   * @param {string} requestId The request id QuickAccess was opened with.
   * @throws {Error} If the page or the user ended it.
   */
  static assertPending(requestId) {
    PendingPasskeyRequestService.get(requestId);
  }

  /**
   * Give the answer of a request waiting for the user. The first answer wins.
   * @param {string} requestId The request id QuickAccess was opened with.
   * @param {{success: boolean, result: object}} answer The answer for the hook.
   */
  static settle(requestId, answer) {
    PendingPasskeyRequestService.pendingByRequestId.get(requestId)?.settle(answer);
  }

  /**
   * Open QuickAccess on the request and wait for its port: the detached window, or the attached popup on Safari.
   * @param {string} requestType "create" or "get".
   * @param {string} requestId The request id.
   * @returns {Promise<Port>} The QuickAccess port.
   * @private
   */
  static openQuickAccess(requestType, requestId) {
    const queryParameters = [
      { name: "feature", value: `passkey-${requestType}` },
      { name: "requestId", value: requestId },
    ];
    return RequestInQuickAccessService.open(queryParameters);
  }

  /**
   * Tell QuickAccess the page ended the request, so it closes: the user's choice could no longer answer the page.
   * @param {Port} quickAccessPort The QuickAccess port.
   * @private
   */
  static closeQuickAccess(quickAccessPort) {
    // Throws when QuickAccess is already closed.
    try {
      quickAccessPort.emit("passbolt.passkey.request-ended");
    } catch {
      // Already closed.
    }
  }
}

export default PendingPasskeyRequestService;
