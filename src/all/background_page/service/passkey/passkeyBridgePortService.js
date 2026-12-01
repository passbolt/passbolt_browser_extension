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
import { PASSKEY_REPLACED_ANSWER } from "../../../common/passkey/passkeyBridgeProtocol";
import VerifyPasskeyRequestSenderService from "./verifyPasskeyRequestSenderService";

/**
 * Keeps track of the ports the passkey bridge opens, one per passkey request: a document has one open port at a time.
 */
class PasskeyBridgePortService {
  /**
   * The open passkey bridge port of each document, by document key.
   * @type {Map<string, Port>}
   */
  static openPortsByDocument = new Map();

  /**
   * The key of the port's document: its documentId, or its tab and frame where the browser gives no documentId
   * (Firefox before 153, Safari). The frame id fallback is enough: a document that navigates away closes its port.
   * @param {Port} port The runtime port the bridge opened.
   * @returns {string}
   */
  static getDocumentKey(port) {
    return port.sender.documentId ?? `${port.sender.tab.id}:${port.sender.frameId}`;
  }

  /**
   * Make a newly connected port the open one of its document, closing the one it replaces. A port that is not from an
   * active top document is disconnected at once, so a prerendered document never replaces the open port of a document.
   * @param {Port} port The runtime port the bridge opened.
   * @returns {boolean} Whether the port is open.
   */
  static open(port) {
    if (!VerifyPasskeyRequestSenderService.isActiveTopDocument(port.sender)) {
      PasskeyBridgePortService.disconnect(port);
      return false;
    }
    port.onDisconnect.addListener(() => PasskeyBridgePortService.forgetPort(port));
    PasskeyBridgePortService.replaceDocumentPort(port);
    return true;
  }

  /**
   * Open the port, then hand its first message, the passkey request, to the handler. The listener is attached
   * synchronously, as the bridge sends its request right after connecting, and stays: the bridge's later keepalive
   * messages keep the service worker alive while passbolt waits for the user.
   * @param {Port} port The runtime port the bridge opened.
   * @param {function(object): Promise<void>} handler Called with the request, written by the page.
   */
  static onRequest(port, handler) {
    if (!PasskeyBridgePortService.open(port)) {
      return;
    }

    let hasRequest = false;
    port.onMessage.addListener(async (message) => {
      if (hasRequest) {
        return;
      }

      hasRequest = true;
      await handler(message);
    });
  }

  /**
   * Send the answer, unless the bridge is gone meanwhile, then close the port. Firefox throws when posting on a port
   * that just disconnected: there is then nobody left to answer.
   * @param {Port} port The runtime port the bridge opened.
   * @param {{success: boolean, result: object}} answer The answer for the hook.
   */
  static postAnswer(port, answer) {
    if (!PasskeyBridgePortService.isOpen(port)) {
      return;
    }
    try {
      port.postMessage(answer);
    } catch {
      console.debug("Passkey answer not sent: the passkey bridge port is already disconnected.");
    }
    PasskeyBridgePortService.closePort(port);
  }

  /**
   * Tell the bridge how the request goes, keeping the port open for the final answer.
   * @param {Port} port The runtime port the bridge opened.
   * @param {{success: boolean, result: object}} message The message for the hook.
   */
  static notify(port, message) {
    if (!PasskeyBridgePortService.isOpen(port)) {
      return;
    }
    try {
      port.postMessage(message);
    } catch {
      console.debug("Passkey message not sent: the passkey bridge port is already disconnected.");
    }
  }

  /**
   * Make the port the open one of its document, closing the one it replaces. The replaced bridge is told so, and stays
   * silent towards the hook: a bridge that relays a newer request already ended its older relay itself.
   * @param {Port} port The port of an active document that just connected.
   */
  static replaceDocumentPort(port) {
    const documentKey = PasskeyBridgePortService.getDocumentKey(port);
    const previousPort = PasskeyBridgePortService.openPortsByDocument.get(documentKey);
    if (previousPort) {
      // Firefox throws when the bridge already disconnected it.
      try {
        previousPort.postMessage(PASSKEY_REPLACED_ANSWER);
      } catch {
        // Already disconnected.
      }
      PasskeyBridgePortService.closePort(previousPort);
    }
    PasskeyBridgePortService.openPortsByDocument.set(documentKey, port);
  }

  /**
   * Whether the port is still the open one of its document: not disconnected, closed or replaced.
   * @param {Port} port The runtime port the bridge opened.
   * @returns {boolean}
   */
  static isOpen(port) {
    return PasskeyBridgePortService.openPortsByDocument.get(PasskeyBridgePortService.getDocumentKey(port)) === port;
  }

  /**
   * Close the port from the background.
   * @param {Port} port The port to close.
   */
  static closePort(port) {
    PasskeyBridgePortService.forgetPort(port);
    PasskeyBridgePortService.disconnect(port);
  }

  /**
   * Forget the port, unless a newer one already replaced it for its document.
   * @param {Port} port The port that closed.
   */
  static forgetPort(port) {
    if (PasskeyBridgePortService.isOpen(port)) {
      PasskeyBridgePortService.openPortsByDocument.delete(PasskeyBridgePortService.getDocumentKey(port));
    }
  }

  /**
   * Disconnect a runtime port. Firefox throws when the port is already disconnected, and there is nothing left to do.
   * @param {Port} port The runtime port.
   */
  static disconnect(port) {
    try {
      port.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}

export default PasskeyBridgePortService;
