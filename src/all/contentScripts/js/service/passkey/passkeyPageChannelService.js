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
   * Send a passkey request to the bridge and wait until it ends. The request steps aside when the bridge is silent
   * (extension reloaded, bridge missing) or the request cannot be sent, so the page never waits for an answer that
   * will not come.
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
  request(request, { signal, answerTimeout = null } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const channel = new MessageChannel();
      const port = channel.port1;
      // Aborting it removes the abort listener, which cannot throw even when the signal is not an AbortSignal.
      const listening = new AbortController();
      let timer = null;
      let taken = false;
      let answerDeadline = null;

      const finish = (settle) => {
        clearTimeout(timer);
        port.close();
        listening.abort();
        settle();
      };
      const end = (outcome, fields = {}) =>
        resolve({ outcome, credential: null, errorName: null, taken, answerDeadline, ...fields });
      const stepAside = () => end(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE);
      // Tells the bridge to drop the request, so the background stops working on it.
      const cancel = (settle) => {
        port.postMessage({ type: PASSKEY_CANCEL_TYPE });
        finish(settle);
      };
      const onAbort = () => cancel(() => reject(signal.reason));
      const onAnswerTimeout = () => cancel(() => end(PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT));
      const waitForAck = (slicesLeft) => {
        timer = setTimeout(() => (slicesLeft > 1 ? waitForAck(slicesLeft - 1) : cancel(stepAside)), ACK_WAIT_SLICE_MS);
      };

      port.onmessage = (event) => {
        const answer = event.data;
        const action = answer?.result?.action;
        if (action === PASSKEY_ACTION.RECEIVED) {
          clearTimeout(timer);
          if (answerTimeout !== null) {
            answerDeadline = Date.now() + answerTimeout;
            timer = setTimeout(onAnswerTimeout, answerTimeout);
          }
          return;
        }
        if (action === PASSKEY_ACTION.TAKEN) {
          taken = true;
          return;
        }
        if (answer?.success === false) {
          finish(() => end(PASSKEY_PAGE_REQUEST_OUTCOME.FAILED, { errorName: answer.result?.name ?? null }));
          return;
        }
        if (action === PASSKEY_ACTION.ANSWER) {
          finish(() => end(PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, { credential: answer.result.credential }));
          return;
        }
        finish(stepAside);
      };
      waitForAck(ACK_WAIT_SLICES);
      try {
        signal?.addEventListener("abort", onAbort, { signal: listening.signal });
        const message = {
          type: PASSKEY_REQUEST_TYPE,
          version: PASSKEY_PROTOCOL_VERSION,
          requestType: request.requestType,
          mediation: request.mediation,
          publicKey: request.publicKey,
        };
        window.postMessage(message, window.location.origin, [channel.port2]);
      } catch {
        // The request cannot be cloned (DataCloneError), or the signal is not an AbortSignal: the browser decides.
        finish(stepAside);
      }
    });
  }
}

export default PasskeyPageChannelService;
