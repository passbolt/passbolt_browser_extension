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
  PASSKEY_CHANNEL_ERROR_NAME,
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_PROTOCOL_VERSION,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyChannelEnvelope from "../../../../common/passkey/passkeyChannelEnvelope";

/**
 * The channel service waits 500 ms for the bridge to say it received the request, counted in slices: a long page
 * task delays every slice, so the bridge's message, queued meanwhile, runs before the last one fires.
 */
const ACK_WAIT_SLICE_MS = 50;
const ACK_WAIT_SLICES = 10;

/**
 * How long the patch holds the page's requests, from its install, until the bridge offers the channel. Once it is
 * over without a channel, the requests go to the browser until a bridge offers one.
 */
const CHANNEL_HOLD_TIMEOUT_MS = 1000;

/**
 * How a request to passbolt ended.
 * - ANSWERED: passbolt answered with a credential.
 * - FAILED: passbolt answered with an error.
 * - STEPPED_ASIDE: passbolt lets the browser handle the request, or the bridge could not be reached.
 * - TIMED_OUT: no final answer came in time.
 */
export const PASSKEY_PAGE_REQUEST_OUTCOME = Object.freeze({
  ANSWERED: "answered",
  FAILED: "failed",
  STEPPED_ASIDE: "stepped-aside",
  TIMED_OUT: "timed-out",
});

/**
 * Carries the passkey requests of the page patch to the passkey bridge, and their answers back. Runs in the page MAIN
 * world. The bridge creates the channel and offers it to the patch: the patch adopts it, and every request travels on
 * it in an envelope, told apart by its message id. A bridge injected again after an extension update or reload offers
 * a new channel, which the patch adopts for its next requests: the first patch stays in charge of the page.
 */
class PasskeyPageChannelService {
  constructor() {
    /**
     * The patch's port of the channel it adopted last, null until then.
     * @type {MessagePort|null}
     */
    this.port = null;
    /**
     * Whether the requests go to the browser until a bridge offers a channel: none came in time, the bridge was left
     * behind by a previous extension context, or it speaks another protocol version.
     * @type {boolean}
     */
    this.isUnavailable = false;
    /**
     * The requests waiting for their answer, by message id.
     * @type {Map<string, object>}
     */
    this.pendingRequests = new Map();
    this.lastMessageId = 0;
    this.holdTimeoutId = null;
    const { promise, resolve } = Promise.withResolvers();
    // Settles once the patch adopted a channel, or once the hold is over.
    this.readiness = promise;
    this.endHold = resolve;
  }

  /**
   * Listen for the channels the bridges offer, for the page's life. Requests are held until the patch adopts the first
   * one, at most CHANNEL_HOLD_TIMEOUT_MS.
   */
  listenForChannel() {
    window.addEventListener(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, (event) => this.adopt(event));
    this.holdTimeoutId = setTimeout(() => {
      this.isUnavailable = true;
      this.endHold();
    }, CHANNEL_HOLD_TIMEOUT_MS);
  }

  /**
   * Send a passkey request to the bridge and wait until it ends. The request steps aside when it cannot be handled.
   * @param {{requestType: string, mediation: (string|undefined), publicKey: object}} request The request of the page.
   * @param {object} [options] The options of the request.
   * @param {AbortSignal} [options.signal] The page's signal: aborting it cancels the request.
   * @param {number|null} [options.answerTimeout] How long to wait for the final answer once the bridge received the
   *   request, in milliseconds; null for no limit.
   * @returns {Promise<{outcome: string, credential: (object|null), errorName: (string|null), taken: boolean, answerDeadline: (number|null)}>}
   *   How the request ended (see PASSKEY_PAGE_REQUEST_OUTCOME); the credential passbolt answered, in its JSON form;
   *   the name of passbolt's error; whether passbolt showed the request to the user; and when the wait for the answer
   *   ends (epoch ms, null before the bridge received the request or without a limit). Rejects with the abort reason
   *   when the signal aborts.
   */
  async request(request, { signal, answerTimeout = null } = {}) {
    if (signal?.aborted) {
      throw signal.reason;
    }

    // Held until the patch adopted a channel, at most until the hold is over.
    await this.readiness;
    if (signal?.aborted) {
      throw signal.reason;
    }

    if (this.isUnavailable) {
      const outcome = PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE;
      return { outcome, credential: null, errorName: null, taken: false, answerDeadline: null };
    }

    const messageId = this.nextMessageId();
    const { promise, resolve, reject } = Promise.withResolvers();
    // The request stays on this channel, even when the patch adopts a newer one meanwhile.
    const port = this.port;
    const pendingRequest = { messageId, port, answerTimeout, resolve, timer: null, taken: false, answerDeadline: null };
    // Aborting it removes the abort listener, which cannot throw even when the signal is not an AbortSignal.
    const listening = new AbortController();
    const onAbort = () => {
      this.cancel(pendingRequest);
      reject(signal.reason);
    };

    this.pendingRequests.set(messageId, pendingRequest);
    this.waitForAck(pendingRequest, ACK_WAIT_SLICES);

    try {
      signal?.addEventListener("abort", onAbort, { signal: listening.signal });
      const { requestType, mediation, publicKey } = request;
      const event = requestType === "create" ? PASSKEY_CHANNEL_EVENT.CREATE : PASSKEY_CHANNEL_EVENT.GET;
      this.send(port, messageId, event, { data: { requestType, mediation, publicKey } });
    } catch {
      // The request cannot be cloned (DataCloneError), or the signal is not an AbortSignal: the browser decides.
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
    }

    try {
      return await promise;
    } finally {
      clearTimeout(pendingRequest.timer);
      this.pendingRequests.delete(messageId);
      listening.abort();
    }
  }

  /**
   * Adopt the channel a bridge offers, and tell the bridge the patch is ready on it, with the protocol version it
   * speaks. A newer offer, from a bridge injected again, replaces the channel for the next requests. Any script of the
   * page can offer a channel too: it only reaches the page's own calls, which it can wrap anyway.
   * @param {MessageEvent} event The channel-init window event, dispatched by a bridge or by any script of the page.
   * @private
   */
  adopt(event) {
    const port = event.ports?.[0];
    // instanceof can fail across the Firefox Xray boundary, where the tag still tells the type.
    if (!(port instanceof MessagePort) && Object.prototype.toString.call(port) !== "[object MessagePort]") {
      return;
    }

    // Tells the bridge at once its offer is taken, so it offers no other channel the patch would adopt as well.
    event.preventDefault();
    clearTimeout(this.holdTimeoutId);
    // The previous channel stays open: its pending requests still get their answer on it.
    this.port = port;
    this.isUnavailable = false;
    port.onmessage = (messageEvent) => this.handleMessage(port, messageEvent.data);
    this.send(port, this.nextMessageId(), PASSKEY_CHANNEL_EVENT.CHANNEL_READY, {
      data: { version: PASSKEY_PROTOCOL_VERSION },
    });
    this.endHold();
  }

  /**
   * Handle a message of the bridge: it received a request, passbolt showed it to the user, or the final answer. A
   * message that is not a well formed envelope, or not about a request pending on this channel, is dropped.
   * @param {MessagePort} port The patch's port the message came on.
   * @param {*} message The message, written by the bridge or by any script of the page that holds the other port.
   * @private
   */
  handleMessage(port, message) {
    if (!PasskeyChannelEnvelope.isValid(message)) {
      return;
    }

    const pendingRequest = this.pendingRequests.get(message.messageId);
    if (pendingRequest?.port !== port) {
      return;
    }

    if (message.event === PASSKEY_CHANNEL_EVENT.RECEIVED) {
      this.waitForAnswer(pendingRequest);
      return;
    }

    if (message.event === PASSKEY_CHANNEL_EVENT.TAKEN) {
      pendingRequest.taken = true;
      return;
    }

    if (message.event === PASSKEY_CHANNEL_EVENT.ANSWER) {
      this.handleAnswer(pendingRequest, message);
    }
  }

  /**
   * End a request with the bridge's final answer.
   * @param {object} pendingRequest The request the bridge answered.
   * @param {{success: boolean, error: ({name: string}|null), data: (object|null)}} answer The answer.
   * @private
   */
  handleAnswer(pendingRequest, { success, error, data }) {
    if (success) {
      // A success without a credential is an answer the patch does not know: the browser decides.
      const credential = data?.credential ?? null;
      const outcome = credential ? PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED : PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE;
      this.end(pendingRequest, outcome, { credential });
      return;
    }

    if (error?.name === PASSKEY_CHANNEL_ERROR_NAME.CHANNEL_UNAVAILABLE) {
      // A bridge whose channel was replaced meanwhile says nothing about the next requests.
      if (pendingRequest.port === this.port) {
        this.isUnavailable = true;
      }
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
      return;
    }

    if (error?.name === PASSKEY_CHANNEL_ERROR_NAME.STEP_ASIDE) {
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
      return;
    }

    this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.FAILED, { errorName: error?.name ?? null });
  }

  /**
   * Wait for the bridge to say it received the request, one slice at a time; cancel the request and step aside when
   * the last slice ends first.
   * @param {object} pendingRequest The request waiting for its acknowledgement.
   * @param {number} slicesLeft The slices left to wait.
   * @private
   */
  waitForAck(pendingRequest, slicesLeft) {
    pendingRequest.timer = setTimeout(() => {
      if (slicesLeft > 1) {
        this.waitForAck(pendingRequest, slicesLeft - 1);
        return;
      }

      this.cancel(pendingRequest);
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
    }, ACK_WAIT_SLICE_MS);
  }

  /**
   * Once the bridge received the request, wait for its final answer until the answer timeout, if any; then cancel the
   * request and end it as timed out.
   * @param {object} pendingRequest The request the bridge received.
   * @private
   */
  waitForAnswer(pendingRequest) {
    clearTimeout(pendingRequest.timer);
    if (pendingRequest.answerTimeout === null) {
      return;
    }

    pendingRequest.answerDeadline = Date.now() + pendingRequest.answerTimeout;
    pendingRequest.timer = setTimeout(() => {
      this.cancel(pendingRequest);
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT);
    }, pendingRequest.answerTimeout);
  }

  /**
   * Tell the bridge to drop the request, so the background stops working on it.
   * @param {object} pendingRequest The request to cancel.
   * @private
   */
  cancel(pendingRequest) {
    this.send(pendingRequest.port, pendingRequest.messageId, PASSKEY_CHANNEL_EVENT.CANCEL);
  }

  /**
   * End the request with its outcome.
   * @param {object} pendingRequest The request to end.
   * @param {string} outcome How it ended (see PASSKEY_PAGE_REQUEST_OUTCOME).
   * @param {{credential: (object|undefined), errorName: (string|null|undefined)}} [fields] What passbolt answered.
   * @private
   */
  end(pendingRequest, outcome, fields = {}) {
    const { taken, answerDeadline } = pendingRequest;
    pendingRequest.resolve({ outcome, credential: null, errorName: null, taken, answerDeadline, ...fields });
  }

  /**
   * Send a message to the bridge on a channel the patch adopted.
   * @param {MessagePort} port The patch's port of the channel.
   * @param {string} messageId The message id.
   * @param {string} event The event (see PASSKEY_CHANNEL_EVENT).
   * @param {object} [fields] The other fields of the envelope.
   * @private
   */
  send(port, messageId, event, fields) {
    port.postMessage(PasskeyChannelEnvelope.build(messageId, event, fields));
  }

  /**
   * A new message id, counted by the patch.
   * @returns {string}
   * @private
   */
  nextMessageId() {
    this.lastMessageId++;
    return String(this.lastMessageId);
  }
}

export default PasskeyPageChannelService;
