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
import { PASSKEY_CHANNEL_STEP_ASIDE_ANSWER } from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyBridgePortContentScriptService from "./passkeyBridgePortContentScriptService";
import PasskeyBridgeRateLimitContentScriptService from "./passkeyBridgeRateLimitContentScriptService";

/**
 * Relays the patch's passkey requests to the background, one at a time, each on its own runtime port. A conditional
 * request outlives the ports the browser closes while the page waits: it is sent again once the page is visible.
 */
class PasskeyBridgeContentScriptService {
  constructor() {
    /**
     * The request being relayed: a newer request hands it to the browser, as the background keeps one open port per
     * document. Its port is null while a conditional request waits to be sent again.
     * @type {{request: object, onTaken: Function, resolve: Function, port: PasskeyBridgePortContentScriptService|null}|null}
     */
    this.pendingRelay = null;
    this.rateLimitService = new PasskeyBridgeRateLimitContentScriptService();
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.handlePageShow = this.handlePageShow.bind(this);
  }

  /**
   * Relay a request to the background and wait for its answer.
   * @param {object} request The copied, well formed request of the patch.
   * @param {AbortSignal} signal Aborted when the patch cancels the request.
   * @param {Function} onTaken Called when passbolt shows the request to the user.
   * @returns {Promise<{success: boolean, error: object, data: object}|null>} The answer for the patch.
   */
  async relay(request, signal, onTaken) {
    // Browsers refuse a document without focus: this stops pages from opening passbolt's window from the background.
    const isConditionalGet = request.requestType === "get" && request.mediation === "conditional";
    if (!isConditionalGet && !document.hasFocus()) {
      return PASSKEY_CHANNEL_STEP_ASIDE_ANSWER;
    }

    if (!this.rateLimitService.accept()) {
      return PASSKEY_CHANNEL_STEP_ASIDE_ANSWER;
    }

    // The background keeps one open port per document: the pending request goes back to the browser.
    if (this.pendingRelay) {
      this.endRelay(this.pendingRelay, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
    }

    const { promise, resolve } = Promise.withResolvers();
    const relay = { request, onTaken, resolve, port: null };
    this.pendingRelay = relay;
    signal.addEventListener("abort", () => this.endRelay(relay, null), { once: true });

    // A conditional request waits as long as the page does, through hidden times and the back/forward cache.
    if (request.mediation === "conditional") {
      this.watchPageVisibility();
    }

    this.connect(relay);

    return await promise;
  }

  /**
   * Open a port to the background and send it the relay's request.
   * @param {object} relay The pending relay.
   * @private
   */
  connect(relay) {
    const port = new PasskeyBridgePortContentScriptService({
      onTaken: () => this.handleTaken(relay),
      onAnswer: (answer) => this.endRelay(relay, answer),
      onDisconnect: () => this.handleDisconnect(relay, port),
    });

    if (!port.connect(relay.request)) {
      this.endRelay(relay, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      return;
    }

    relay.port = port;
    // The background holds a conditional request until the user picks a passkey, however long the page keeps it.
    if (relay.request.mediation === "conditional" && document.visibilityState === "visible") {
      port.keepAlive();
    }
  }

  /**
   * Keep the background alive while passbolt shows the request to the user, and tell the caller.
   * @param {object} relay The relay passbolt took.
   * @private
   */
  handleTaken(relay) {
    if (this.pendingRelay === relay) {
      relay.port?.keepAlive();
    }

    relay.onTaken();
  }

  /**
   * Handle a port closed without an answer: the service worker stopped (idle in a hidden tab, or the page entered the
   * back/forward cache) or crashed, or the document was not active yet. A conditional request is sent again once the
   * page is visible; a modal one steps aside.
   * @param {object} relay The relay whose port closed.
   * @param {PasskeyBridgePortContentScriptService|null} port The port that closed: an earlier port of the relay is
   *   ignored.
   * @private
   */
  handleDisconnect(relay, port) {
    if (this.pendingRelay !== relay || relay.port !== port) {
      return;
    }

    if (relay.request.mediation !== "conditional") {
      this.endRelay(relay, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      return;
    }

    port?.stopKeepAlive();
    relay.port = null;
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
      this.pendingRelay.port?.stopKeepAlive();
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

    const { port } = this.pendingRelay;
    port?.disconnect();
    this.handleDisconnect(this.pendingRelay, port);
  }

  /**
   * Watch the page's visibility, and its return from the back/forward cache, for the pending conditional request.
   * @private
   */
  watchPageVisibility() {
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    window.addEventListener("pageshow", this.handlePageShow);
  }

  /**
   * Stop watching the page's visibility.
   * @private
   */
  stopWatchingPageVisibility() {
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("pageshow", this.handlePageShow);
  }

  /**
   * Send the request of a relay without a port again, or ping at once for a held one, as the worker may be about to
   * stop after the hidden time.
   * @param {object} relay The pending conditional relay.
   * @private
   */
  resume(relay) {
    if (!relay.port) {
      this.resend(relay);
    } else if (!relay.port.isKeptAlive) {
      relay.port.ping();
      relay.port.keepAlive();
    }
  }

  /**
   * Send the relay's request on a new port, within the page's request limit.
   * @param {object} relay The pending conditional relay.
   * @private
   */
  resend(relay) {
    if (!this.rateLimitService.accept()) {
      this.endRelay(relay, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      return;
    }

    this.connect(relay);
  }

  /**
   * End a relay, once: settle it with the answer, and disconnect from the background so it stops working on it.
   * @param {object} relay The relay to end.
   * @param {{success: boolean, error: object, data: object}|null} answer The answer for the patch, null when the
   *   patch cancelled.
   * @private
   */
  endRelay(relay, answer) {
    if (this.pendingRelay !== relay) {
      return;
    }

    this.pendingRelay = null;
    relay.port?.stopKeepAlive();
    this.stopWatchingPageVisibility();
    relay.resolve(answer);
    relay.port?.disconnect();
  }
}

export default new PasskeyBridgeContentScriptService();
