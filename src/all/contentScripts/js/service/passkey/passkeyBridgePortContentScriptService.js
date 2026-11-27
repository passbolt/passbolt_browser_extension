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
  PASSKEY_ACTION,
  PASSKEY_BRIDGE_PORT_NAME,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_ERROR_NAME,
  PASSKEY_KEEPALIVE_TYPE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/** How often the port pings the background while passbolt waits for the user: Chrome stops an idle service worker after 30 seconds. */
const KEEPALIVE_PERIOD_MS = 25_000;

/**
 * The runtime port of the passkey bridge to the background, for one passkey request: it sends the request, reports
 * the background's answers, and pings the background when asked to keep it alive.
 */
class PasskeyBridgePortContentScriptService {
  /**
   * @constructor
   * @param {object} handlers What to do with what the background says.
   * @param {Function} handlers.onTaken Called when passbolt shows the request to the user.
   * @param {Function} handlers.onAnswer Called with the background's final answer, in the fields of the channel's
   *   envelope, or with null when another bridge of the page took the request over.
   * @param {Function} handlers.onDisconnect Called when the port closes: the service worker stopped (idle in a hidden
   *   tab, or the page entered the back/forward cache) or crashed, or the document was not active yet.
   */
  constructor({ onTaken, onAnswer, onDisconnect }) {
    this.onTaken = onTaken;
    this.onAnswer = onAnswer;
    this.onDisconnect = onDisconnect;
    /**
     * The runtime port, null until connected.
     * @type {Port|null}
     */
    this.port = null;
    /**
     * The interval of the keepalive pings, null when the port does not ping.
     * @type {number|null}
     */
    this.keepaliveIntervalId = null;
  }

  /**
   * Open the port to the background and send it the request.
   * @param {{requestType: string, mediation: (string|undefined), publicKey: object}} request The copied, well formed
   *   request of the patch.
   * @returns {boolean} Whether the port opened and took the request; false when the extension is gone or the port
   *   refused the request.
   */
  connect(request) {
    try {
      this.port = chrome.runtime.connect({ name: PASSKEY_BRIDGE_PORT_NAME });
      this.port.onMessage.addListener((message) => this.handleMessage(message));
      this.port.onDisconnect.addListener(() => this.onDisconnect());
      const { type, version, requestType, mediation, publicKey } = request;
      this.port.postMessage({ type, version, requestType, mediation, publicKey });
    } catch {
      // The extension is gone: connect throws "Extension context invalidated". Or the port closed already.
      this.disconnect();
      return false;
    }

    return true;
  }

  /**
   * Report a message of the background: passbolt took the request, or its final answer.
   * @param {{success: boolean, result: object}} message The message.
   * @private
   */
  handleMessage(message) {
    const action = message?.result?.action;
    if (action === PASSKEY_ACTION.TAKEN) {
      this.onTaken();
      return;
    }

    if (action === PASSKEY_ACTION.REPLACED) {
      this.onAnswer(null);
      return;
    }

    this.onAnswer(PasskeyBridgePortContentScriptService.toChannelAnswer(message));
  }

  /**
   * Translate the background's final answer into the fields of the channel's envelope, so the patch never depends on
   * the background's format.
   * @param {{success: boolean, result: object}} message The background's final answer.
   * @returns {{success: boolean, error: ({name: string}|null), data: ({credential: object}|null)}}
   * @private
   */
  static toChannelAnswer(message) {
    if (message?.success === false) {
      const name = typeof message.result?.name === "string" ? message.result.name : PASSKEY_ERROR_NAME.NOT_ALLOWED;
      return { success: false, error: { name }, data: null };
    }

    if (message?.result?.action === PASSKEY_ACTION.ANSWER) {
      return { success: true, error: null, data: { credential: message.result.credential } };
    }

    return PASSKEY_CHANNEL_STEP_ASIDE_ANSWER;
  }

  /**
   * Whether the port pings the background.
   * @returns {boolean}
   */
  get isKeptAlive() {
    return this.keepaliveIntervalId !== null;
  }

  /**
   * Ping the background every KEEPALIVE_PERIOD_MS until stopped, so the service worker stays alive while the user
   * decides.
   */
  keepAlive() {
    if (this.isKeptAlive) {
      return;
    }

    this.keepaliveIntervalId = setInterval(() => this.ping(), KEEPALIVE_PERIOD_MS);
  }

  /**
   * Stop pinging the background.
   */
  stopKeepAlive() {
    clearInterval(this.keepaliveIntervalId);
    this.keepaliveIntervalId = null;
  }

  /**
   * Ping the background once.
   */
  ping() {
    // Firefox throws when the port is already disconnected: its disconnect listener handles it.
    try {
      this.port.postMessage({ type: PASSKEY_KEEPALIVE_TYPE });
    } catch {
      // Already disconnected.
    }
  }

  /**
   * Disconnect from the background, if connected, so it stops working on the request.
   */
  disconnect() {
    // Firefox throws when the port is already disconnected, and there is nothing left to do.
    try {
      this.port?.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}

export default PasskeyBridgePortContentScriptService;
