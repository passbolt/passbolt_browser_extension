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
     * document. Its background port is null while a conditional request waits to be sent again.
     * @type {{request: object, onTaken: Function, resolve: Function, backgroundPort: Port|null, keepaliveIntervalId: number|null}|null}
     */
    this.pendingRelay = null;
    /**
     * When the latest accepted requests came, in milliseconds, at most MAX_REQUESTS_PER_SECOND of them.
     * @type {Array<number>}
     */
    this.latestRequestTimes = [];
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.handlePageShow = this.handlePageShow.bind(this);
  }

  /**
   * Relay a request to the background and wait for its answer.
   * @param {object} request The copied, well formed request of the hook.
   * @param {AbortSignal} signal Aborted when the hook cancels the request.
   * @param {Function} onTaken Called when passbolt shows the request to the user.
   * @returns {Promise<{success: boolean, result: object}|null>} The answer for the hook: step aside when the
   *   background disconnects from a modal request, a newer request comes or the extension is gone; null when the hook
   *   cancelled or another bridge of the page relays the request.
   */
  async relay(request, signal, onTaken) {
    if (this.countsOneRequestTooMany()) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    if (this.pendingRelay) {
      this.endRelay(this.pendingRelay, PASSKEY_STEP_ASIDE_ANSWER);
    }
    return new Promise((resolve) => {
      const relay = { request, onTaken, resolve, backgroundPort: null, keepaliveIntervalId: null };
      this.pendingRelay = relay;
      signal.addEventListener("abort", () => this.endRelay(relay, null), { once: true });
      if (request.mediation === "conditional") {
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
        window.addEventListener("pageshow", this.handlePageShow);
      }
      this.connect(relay);
    });
  }

  /**
   * Open a port to the background and send it the relay's request.
   * @param {object} relay The pending relay.
   * @private
   */
  connect(relay) {
    let backgroundPort;
    try {
      backgroundPort = chrome.runtime.connect({ name: PASSKEY_BRIDGE_PORT_NAME });
    } catch {
      // The extension is gone: connect throws "Extension context invalidated".
      this.endRelay(relay, PASSKEY_STEP_ASIDE_ANSWER);
      return;
    }
    relay.backgroundPort = backgroundPort;
    backgroundPort.onMessage.addListener((answer) => {
      const action = answer?.result?.action;
      if (action === PASSKEY_ACTION.TAKEN) {
        this.keepAlive(relay);
        relay.onTaken();
        return;
      }
      this.endRelay(relay, action === PASSKEY_ACTION.REPLACED ? null : answer);
    });
    backgroundPort.onDisconnect.addListener(() => this.handleDisconnect(relay, backgroundPort));
    // The background holds a conditional request until the user picks a passkey, however long the page keeps it.
    if (relay.request.mediation === "conditional" && document.visibilityState === "visible") {
      this.keepAlive(relay);
    }
    const { type, version, requestType, mediation, publicKey } = relay.request;
    backgroundPort.postMessage({ type, version, requestType, mediation, publicKey });
  }

  /**
   * Handle a port closed without an answer: the service worker stopped (idle in a hidden tab, or the page entered the
   * back/forward cache) or crashed, or the document was not active yet. A conditional request is sent again once the
   * page is visible; a modal one steps aside.
   * @param {object} relay The relay whose port closed.
   * @param {Port} backgroundPort The port that closed: an earlier port of the relay is ignored.
   * @private
   */
  handleDisconnect(relay, backgroundPort) {
    if (this.pendingRelay !== relay || relay.backgroundPort !== backgroundPort) {
      return;
    }
    if (relay.request.mediation !== "conditional") {
      this.endRelay(relay, PASSKEY_STEP_ASIDE_ANSWER);
      return;
    }
    this.stopKeepAlive(relay);
    relay.backgroundPort = null;
    if (document.visibilityState === "visible") {
      this.resend(relay);
    }
  }

  /**
   * Pause the keepalive of a conditional request while the page is hidden, so the service worker may stop; resume it,
   * or send the request again, when the page is visible.
   * @private
   */
  handleVisibilityChange() {
    if (document.visibilityState === "visible") {
      this.resume(this.pendingRelay);
    } else {
      this.stopKeepAlive(this.pendingRelay);
    }
  }

  /**
   * Send the conditional request again on a new port when the page comes back from the back/forward cache: Chrome
   * closes the ports of a cached page, and the page may not have been told yet.
   * @param {PageTransitionEvent} event The pageshow event.
   * @private
   */
  handlePageShow(event) {
    if (!event.persisted) {
      return;
    }
    const { backgroundPort } = this.pendingRelay;
    this.disconnect(backgroundPort);
    this.handleDisconnect(this.pendingRelay, backgroundPort);
  }

  /**
   * Send the request of a relay without a port again, or ping at once for a held one, as the worker may be about to
   * stop after the hidden time.
   * @param {object} relay The pending conditional relay.
   * @private
   */
  resume(relay) {
    if (!relay.backgroundPort) {
      this.resend(relay);
    } else if (relay.keepaliveIntervalId === null) {
      this.ping(relay);
      this.keepAlive(relay);
    }
  }

  /**
   * Send the relay's request on a new port, within the page's request limit.
   * @param {object} relay The pending conditional relay.
   * @private
   */
  resend(relay) {
    if (this.countsOneRequestTooMany()) {
      this.endRelay(relay, PASSKEY_STEP_ASIDE_ANSWER);
      return;
    }
    this.connect(relay);
  }

  /**
   * End a relay, once: settle it with the answer, and disconnect from the background so it stops working on it.
   * @param {object} relay The relay to end.
   * @param {{success: boolean, result: object}|null} answer The answer for the hook, null when the hook cancelled.
   * @private
   */
  endRelay(relay, answer) {
    if (this.pendingRelay !== relay) {
      return;
    }
    this.pendingRelay = null;
    this.stopKeepAlive(relay);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("pageshow", this.handlePageShow);
    relay.resolve(answer);
    this.disconnect(relay.backgroundPort);
  }

  /**
   * Disconnect from the background, if connected.
   * @param {Port|null} backgroundPort The port.
   * @private
   */
  disconnect(backgroundPort) {
    // Firefox throws when the port is already disconnected, and there is nothing left to do.
    try {
      backgroundPort?.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  /**
   * Ping the background until the relay ends or pauses, so the service worker stays alive while the user decides.
   * @param {object} relay The relay passbolt took or holds.
   * @private
   */
  keepAlive(relay) {
    if (this.pendingRelay !== relay || relay.keepaliveIntervalId !== null) {
      return;
    }
    relay.keepaliveIntervalId = setInterval(() => this.ping(relay), KEEPALIVE_PERIOD);
  }

  /**
   * Stop pinging the background for the relay.
   * @param {object} relay The relay.
   * @private
   */
  stopKeepAlive(relay) {
    clearInterval(relay.keepaliveIntervalId);
    relay.keepaliveIntervalId = null;
  }

  /**
   * Ping the background once.
   * @param {object} relay The relay.
   * @private
   */
  ping(relay) {
    // Firefox throws when the port is already disconnected: its disconnect listener handles the relay.
    try {
      relay.backgroundPort.postMessage({ type: PASSKEY_KEEPALIVE_TYPE });
    } catch {
      // Already disconnected.
    }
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
