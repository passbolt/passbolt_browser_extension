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
import {
  PASSKEY_ACTION,
  PASSKEY_BRIDGE_PORT_NAME,
  PASSKEY_KEEPALIVE_TYPE,
  PASSKEY_STEP_ASIDE_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/** The most requests a page can make per second. */
const MAX_REQUESTS_PER_SECOND = 5;

/** How often the bridge pings the background while passbolt waits for the user: Chrome stops an idle service worker after 30 seconds. */
const KEEPALIVE_PERIOD = 25_000;

/**
 * Relays the hook's passkey requests to the background over one runtime port per request. It uses chrome.* and no
 * node_modules, so the bridge bundle stays small and free of the browser polyfill.
 */
class PasskeyBridgeContentScriptService {
  constructor() {
    /**
     * The request being relayed: a newer request hands it to the browser, as the background keeps one open port per
     * document.
     * @type {{backgroundPort: Port, resolve: Function, keepaliveIntervalId: number|null}|null}
     */
    this.pendingRelay = null;
    /**
     * When the latest accepted requests came, in milliseconds, at most MAX_REQUESTS_PER_SECOND of them.
     * @type {Array<number>}
     */
    this.latestRequestTimes = [];
  }

  /**
   * Relay a request to the background and wait for its answer.
   * @param {object} request The copied, well formed request of the hook.
   * @param {AbortSignal} signal Aborted when the hook cancels the request.
   * @param {Function} onTaken Called when passbolt shows the request to the user.
   * @returns {Promise<{success: boolean, result: object}|null>} The answer for the hook: step aside when the
   *   background disconnects, a newer request comes or the extension is gone; null when the hook cancelled or
   *   another bridge of the page relays the request.
   */
  async relay(request, signal, onTaken) {
    if (this.countsOneRequestTooMany()) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    if (this.pendingRelay) {
      this.endRelay(this.pendingRelay, PASSKEY_STEP_ASIDE_ANSWER);
    }
    let backgroundPort;
    try {
      backgroundPort = chrome.runtime.connect({ name: PASSKEY_BRIDGE_PORT_NAME });
    } catch {
      // The extension is gone: connect throws "Extension context invalidated".
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    return new Promise((resolve) => {
      const relay = { backgroundPort, resolve, keepaliveIntervalId: null };
      this.pendingRelay = relay;
      backgroundPort.onMessage.addListener((answer) => {
        const action = answer?.result?.action;
        if (action === PASSKEY_ACTION.TAKEN) {
          this.keepAlive(relay);
          onTaken();
          return;
        }
        this.endRelay(relay, action === PASSKEY_ACTION.REPLACED ? null : answer);
      });
      backgroundPort.onDisconnect.addListener(() => this.endRelay(relay, PASSKEY_STEP_ASIDE_ANSWER));
      signal.addEventListener("abort", () => this.endRelay(relay, null), { once: true });
      backgroundPort.postMessage({
        type: request.type,
        version: request.version,
        requestType: request.requestType,
        mediation: request.mediation,
        publicKey: request.publicKey,
      });
    });
  }

  /**
   * End a relay, once: settle it with the answer, and disconnect from the background so it stops working on it.
   * @param {{backgroundPort: Port, resolve: Function}} relay The relay to end.
   * @param {{success: boolean, result: object}|null} answer The answer for the hook, null when the hook cancelled.
   * @private
   */
  endRelay(relay, answer) {
    if (this.pendingRelay !== relay) {
      return;
    }
    this.pendingRelay = null;
    clearInterval(relay.keepaliveIntervalId);
    relay.resolve(answer);
    // Firefox throws when the port is already disconnected, and there is nothing left to do.
    try {
      relay.backgroundPort.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  /**
   * Ping the background until the relay ends, so the service worker stays alive while the user decides.
   * @param {{backgroundPort: Port, keepaliveIntervalId: number|null}} relay The relay passbolt took.
   * @private
   */
  keepAlive(relay) {
    if (this.pendingRelay !== relay || relay.keepaliveIntervalId !== null) {
      return;
    }
    relay.keepaliveIntervalId = setInterval(() => {
      // Firefox throws when the port is already disconnected: its disconnect listener ends the relay.
      try {
        relay.backgroundPort.postMessage({ type: PASSKEY_KEEPALIVE_TYPE });
      } catch {
        // Already disconnected.
      }
    }, KEEPALIVE_PERIOD);
  }

  /**
   * Count the request, unless it is one too many for the last second.
   * @returns {boolean} true when the page already made MAX_REQUESTS_PER_SECOND requests in the last second.
   * @private
   */
  countsOneRequestTooMany() {
    const now = Date.now();
    const times = this.latestRequestTimes;
    if (times.length === MAX_REQUESTS_PER_SECOND && now - times[0] < 1000) {
      return true;
    }
    times.push(now);
    if (times.length > MAX_REQUESTS_PER_SECOND) {
      times.shift();
    }
    return false;
  }
}

export default new PasskeyBridgeContentScriptService();
