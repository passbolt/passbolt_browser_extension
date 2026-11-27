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
import {
  PASSKEY_CANCEL_TYPE,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/**
 * The passkey bridge's end of the channel of one passkey request of the page patch: the MessagePort the patch
 * transferred with the request, in a window message. It acknowledges the request, reports its cancel, and gives the
 * patch passbolt's progress and answer.
 */
class PasskeyBridgeChannelContentScriptService {
  /**
   * @constructor
   * @param {MessagePort} port The port the patch transferred with its request.
   */
  constructor(port) {
    this.port = port;
    this.cancelled = new AbortController();
    this.port.onmessage = (event) => this.handleMessage(event.data);
  }

  /**
   * Aborted when the patch cancels the request.
   * @returns {AbortSignal}
   */
  get signal() {
    return this.cancelled.signal;
  }

  /**
   * Handle a message of the patch: it only ever cancels the request.
   * @param {{type: string}} message The message.
   * @private
   */
  handleMessage(message) {
    if (message?.type === PASSKEY_CANCEL_TYPE) {
      this.cancelled.abort();
    }
  }

  /**
   * Open the channel of a window message when it is a passkey request of the patch, and tell the patch the bridge
   * received it.
   * @param {MessageEvent} event The window message, posted by the patch or by any script of the page.
   * @returns {PasskeyBridgeChannelContentScriptService|null} The channel, null when the message is not a passkey
   *   request of the patch: it gets no answer.
   */
  static open(event) {
    if (!PasskeyBridgeChannelContentScriptService.isPatchRequest(event)) {
      return null;
    }

    const channel = new PasskeyBridgeChannelContentScriptService(event.ports[0]);
    channel.port.postMessage(PASSKEY_RECEIVED_ANSWER);

    return channel;
  }

  /**
   * Tell the patch that passbolt shows the request to the user.
   */
  notifyTaken() {
    this.port.postMessage(PASSKEY_TAKEN_ANSWER);
  }

  /**
   * Give the patch passbolt's answer to the request.
   * @param {{success: boolean, result: object}} answer The answer.
   */
  postAnswer(answer) {
    this.port.postMessage(answer);
  }

  /**
   * Tell the patch to let the browser handle the request.
   */
  stepAside() {
    this.port.postMessage(PASSKEY_STEP_ASIDE_ANSWER);
  }

  /**
   * Whether the message is a passkey request the patch posted to this window, with exactly one MessagePort to answer
   * on. It proves nothing about who wrote it: the background takes the origin from the port's sender, never from the
   * message. A page can dispatch its own MessageEvent with any source, origin and ports: only the browser's events are
   * trusted.
   * @param {MessageEvent} event The window message.
   * @returns {boolean}
   * @private
   */
  static isPatchRequest(event) {
    if (event.isTrusted !== true || event.source !== window || event.ports?.length !== 1) {
      return false;
    }

    // Compare with location.origin, never window.origin: window.origin is "null" in a sandboxed document and would match.
    if (event.origin !== window.location.origin || event.data?.type !== PASSKEY_REQUEST_TYPE) {
      return false;
    }

    // instanceof can fail across the Firefox Xray boundary, where the tag still tells the type.
    const port = event.ports[0];
    return port instanceof MessagePort || Object.prototype.toString.call(port) === "[object MessagePort]";
  }
}

export default PasskeyBridgeChannelContentScriptService;
