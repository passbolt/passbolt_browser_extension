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
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
  PASSKEY_PROTOCOL_VERSION,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyChannelEnvelope from "../../../../common/passkey/passkeyChannelEnvelope";

/**
 * The bridge offers the channel to the patch every CHANNEL_INIT_PING_PERIOD_MS, at most CHANNEL_INIT_MAX_PINGS times,
 * until the patch adopts one. Both scripts run at document_start, in an order the registration does not guarantee.
 */
const CHANNEL_INIT_PING_PERIOD_MS = 50;
const CHANNEL_INIT_MAX_PINGS = 20;

/**
 * The bridge's end of the channel with the page patch: one MessageChannel per document, which the bridge creates and
 * offers to the patch until the patch adopts it. It acknowledges the patch's requests, routes them to the handler of
 * their event, reports their cancel, and gives the patch passbolt's progress and answers. Runs in the ISOLATED world.
 */
class PasskeyBridgeChannelContentScriptService {
  constructor() {
    /**
     * The bridge's ports of the channels offered to the patch, until the patch adopts one.
     * @type {Array<MessagePort>}
     */
    this.offeredPorts = [];
    /**
     * The bridge's port of the channel the patch adopted, null until then.
     * @type {MessagePort|null}
     */
    this.port = null;
    /**
     * Whether the patch that adopted the channel speaks the bridge's protocol version.
     * @type {boolean}
     */
    this.isPatchVersionSupported = false;
    this.pingCount = 0;
    this.pingTimeoutId = null;
    /**
     * The handlers of the patch's requests, by event.
     * @type {Map<string, Function>}
     */
    this.handlers = new Map();
    /**
     * The cancel of each request being handled, by message id.
     * @type {Map<string, AbortController>}
     */
    this.cancellations = new Map();
  }

  /**
   * Handle the patch's requests of an event.
   * @param {string} event The event (see PASSKEY_CHANNEL_EVENT).
   * @param {Function} handler Called with the message id, the request data, still written by the page, and a signal
   *   aborted when the patch cancels the request.
   */
  on(event, handler) {
    this.handlers.set(event, handler);
  }

  /**
   * Ping the patch with a channel until it adopts one.
   */
  open() {
    this.ping();
  }

  /**
   * Give the patch passbolt's progress: passbolt shows the request to the user.
   * @param {string} messageId The id the patch gave the request.
   */
  notifyTaken(messageId) {
    this.send(messageId, PASSKEY_CHANNEL_EVENT.TAKEN);
  }

  /**
   * Give the patch the answer to its request, if any.
   * @param {string} messageId The id the patch gave the request.
   * @param {{success: boolean, error: object, data: object}|null} answer The answer, in the fields of the envelope;
   *   null when there is none to give: the patch cancelled, or another bridge of the page answers.
   */
  postAnswer(messageId, answer) {
    this.cancellations.delete(messageId);
    if (answer) {
      this.send(messageId, PASSKEY_CHANNEL_EVENT.ANSWER, answer);
    }
  }

  /**
   * Tell the patch to let the browser handle the request.
   * @param {string} messageId The id the patch gave the request.
   */
  stepAside(messageId) {
    this.postAnswer(messageId, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
  }

  /**
   * Ping the patch with a new channel, and ping it again later until it adopts one. The channel-init event is
   * dispatched synchronously, and the patch cancels it when it adopts the channel: the bridge then offers no other one.
   * The event reaches the page's scripts as well, which can read the channel or offer their own, depending on which
   * script runs first: they only reach the page's own calls, which they can wrap anyway. A port can be transferred
   * once, so each ping carries the port of a new channel.
   * @private
   */
  ping() {
    const channel = new MessageChannel();
    const port = channel.port1;
    port.onmessage = (event) => this.handleMessage(port, event.data);
    this.offeredPorts.push(port);
    this.pingCount++;
    const offer = new MessageEvent(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, { ports: [channel.port2], cancelable: true });
    const isTaken = !window.dispatchEvent(offer);

    if (!isTaken && this.port === null && this.pingCount < CHANNEL_INIT_MAX_PINGS) {
      this.pingTimeoutId = setTimeout(() => this.ping(), CHANNEL_INIT_PING_PERIOD_MS);
    }
  }

  /**
   * Handle a message on one of the bridge's ports: the patch adopting the channel, then its requests and cancels.
   * Anything else, or a message that is not a well formed envelope, is dropped.
   * @param {MessagePort} port The port the message came on.
   * @param {*} message The message, written by the patch or by any script of the page that holds the other port.
   * @private
   */
  handleMessage(port, message) {
    if (!PasskeyChannelEnvelope.isValid(message)) {
      return;
    }

    if (this.port === null) {
      if (message.event === PASSKEY_CHANNEL_EVENT.CHANNEL_READY) {
        this.establish(port, message.data?.version === PASSKEY_PROTOCOL_VERSION);
      }
      return;
    }

    // Only the adopted channel carries requests.
    if (port !== this.port) {
      return;
    }

    if (message.event === PASSKEY_CHANNEL_EVENT.CANCEL) {
      this.cancellations.get(message.messageId)?.abort();
      return;
    }

    const handler = this.handlers.get(message.event);
    if (handler) {
      this.handleRequest(handler, message);
    }
  }

  /**
   * Keep the channel the patch adopted, stop offering, and close the other offered channels.
   * @param {MessagePort} port The bridge's port of the adopted channel.
   * @param {boolean} isPatchVersionSupported Whether the patch speaks the bridge's protocol version.
   * @private
   */
  establish(port, isPatchVersionSupported) {
    clearTimeout(this.pingTimeoutId);
    this.port = port;
    this.isPatchVersionSupported = isPatchVersionSupported;
    for (const offeredPort of this.offeredPorts) {
      if (offeredPort !== port) {
        offeredPort.close();
      }
    }

    this.offeredPorts = [];
  }

  /**
   * Tell the patch the bridge received its request, then hand the request to the handler of its event. A patch that
   * speaks another protocol version is told the channel is unavailable instead.
   * @param {Function} handler The handler.
   * @param {{messageId: string, data: (object|null)}} message The request.
   * @private
   */
  handleRequest(handler, message) {
    const { messageId, data } = message;
    // A script of the page that holds the other port could reuse the id of a pending request, and take its answer.
    if (this.cancellations.has(messageId)) {
      return;
    }

    const cancelled = new AbortController();
    this.cancellations.set(messageId, cancelled);
    this.send(messageId, PASSKEY_CHANNEL_EVENT.RECEIVED);
    if (!this.isPatchVersionSupported) {
      this.postAnswer(messageId, PASSKEY_CHANNEL_UNAVAILABLE_ANSWER);
      return;
    }

    handler(messageId, data, cancelled.signal);
  }

  /**
   * Send a message to the patch.
   * @param {string} messageId The id the patch gave the request.
   * @param {string} event The event.
   * @param {object} [fields] The other fields of the envelope.
   * @private
   */
  send(messageId, event, fields) {
    this.port.postMessage(PasskeyChannelEnvelope.build(messageId, event, fields));
  }
}

export default PasskeyBridgeChannelContentScriptService;
