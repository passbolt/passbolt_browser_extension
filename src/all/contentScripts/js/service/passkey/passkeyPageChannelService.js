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
  PASSKEY_CANCEL_TYPE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/**
 * The channel service waits 500 ms for the bridge to say it received the request, counted in slices: a long page
 * task delays every slice, so the bridge's message, queued meanwhile, runs before the last one fires.
 */
const ACK_WAIT_SLICE_MS = 50;
const ACK_WAIT_SLICES = 10;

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
 * world. Each request travels on a MessageChannel of its own: its second port goes to the bridge with the request, in
 * a window message.
 */
class PasskeyPageChannelService {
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

    const channel = new MessageChannel();
    const { promise, resolve, reject } = Promise.withResolvers();
    const pendingRequest = {
      port: channel.port1,
      answerTimeout,
      resolve,
      timer: null,
      taken: false,
      answerDeadline: null,
    };
    // Aborting it removes the abort listener, which cannot throw even when the signal is not an AbortSignal.
    const listening = new AbortController();
    const onAbort = () => {
      this.cancel(pendingRequest);
      reject(signal.reason);
    };

    pendingRequest.port.onmessage = (event) => this.handleMessage(pendingRequest, event.data);
    this.waitForAck(pendingRequest, ACK_WAIT_SLICES);

    try {
      signal?.addEventListener("abort", onAbort, { signal: listening.signal });
      const message = PasskeyPageChannelService.toRequestMessage(request);
      window.postMessage(message, window.location.origin, [channel.port2]);
    } catch {
      // The request cannot be cloned (DataCloneError), or the signal is not an AbortSignal: the browser decides.
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
    }

    try {
      return await promise;
    } finally {
      clearTimeout(pendingRequest.timer);
      pendingRequest.port.close();
      listening.abort();
    }
  }

  /**
   * Handle a message of the bridge: it received the request, passbolt showed it to the user, or the final answer.
   * @param {object} pendingRequest The request waiting for its answer.
   * @param {{success: boolean, result: object}} answer The message.
   * @private
   */
  handleMessage(pendingRequest, answer) {
    const action = answer?.result?.action;
    if (action === PASSKEY_ACTION.RECEIVED) {
      this.waitForAnswer(pendingRequest);
      return;
    }

    if (action === PASSKEY_ACTION.TAKEN) {
      pendingRequest.taken = true;
      return;
    }

    if (answer?.success === false) {
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.FAILED, { errorName: answer.result?.name ?? null });
      return;
    }

    if (action === PASSKEY_ACTION.ANSWER) {
      this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, { credential: answer.result.credential });
      return;
    }

    this.end(pendingRequest, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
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
    pendingRequest.port.postMessage({ type: PASSKEY_CANCEL_TYPE });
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
   * The window message carrying the request to the bridge: only the fields of a passkey request.
   * @param {{requestType: string, mediation: (string|undefined), publicKey: object}} request The request of the page.
   * @returns {object}
   * @private
   */
  static toRequestMessage(request) {
    return {
      type: PASSKEY_REQUEST_TYPE,
      version: PASSKEY_PROTOCOL_VERSION,
      requestType: request.requestType,
      mediation: request.mediation,
      publicKey: request.publicKey,
    };
  }
}

export default PasskeyPageChannelService;
