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
  PASSKEY_HOOK_GUARD_KEY,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/**
 * The hook waits 500 ms for the bridge to say it received the request, counted in slices: a long page task delays
 * every slice, so the bridge's message, queued meanwhile, runs before the last one fires.
 */
const ACK_WAIT_SLICE_MS = 50;
const ACK_WAIT_SLICES = 10;

/**
 * How long the hook waits for the final answer: the page's timeout within the WebAuthn recommended range, 5 minutes
 * when it gives none. Chromium does not end a ceremony before 3 minutes.
 */
const MIN_ANSWER_TIMEOUT_MS = 3 * 60 * 1000;
const MAX_ANSWER_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_ANSWER_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * The mediations passbolt serves, per call. Silent needs no UI, conditional create and immediate get are not served:
 * they stay with the browser, and never take the place of a pending conditional get.
 */
const SERVED_MEDIATIONS = {
  create: [undefined, "optional", "required"],
  get: [undefined, "optional", "required", "conditional"],
};

/** The members of the options passbolt reads. Any other credential type asked for (password, identity...) stays with the browser. */
const SERVED_OPTION_MEMBERS = ["publicKey", "signal", "mediation"];

/**
 * The passkey hook. Runs in the page MAIN world at document_start, in the top frame (see
 * PasskeyContentScriptRegistrationService).
 * It has no extension API: it hands each passkey request to the passkey bridge and decides nothing itself.
 */
class PasskeyPagePatchService {
  /**
   * Wrap the browser's create and get of navigator.credentials, once per page.
   */
  static install() {
    if (typeof CredentialsContainer === "undefined") {
      return;
    }
    // The prototype, not the instance: WebKit can hand the page a fresh navigator.credentials, dropping a patch on it.
    const prototype = CredentialsContainer.prototype;
    /*
     * Open tabs get the passkey scripts again when they are registered anew (extension update or reload, Safari and
     * Firefox on their own too). The first hook stays in charge, and keeps talking to whichever bridge is alive.
     */
    const guard = Symbol.for(PASSKEY_HOOK_GUARD_KEY);
    if (Object.hasOwn(prototype, guard)) {
      return;
    }
    Object.defineProperty(prototype, guard, { value: true });

    prototype.create = PasskeyPagePatchService.hook(prototype.create, "create");
    prototype.get = PasskeyPagePatchService.hook(prototype.get, "get");
  }

  /**
   * Ask passbolt through the bridge. Resolves when passbolt steps aside, or when the bridge is silent (extension
   * reloaded, bridge missing), so the page never waits for an answer that will not come.
   * @param {string} requestType "create" or "get"
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<void>} Rejects with the abort reason when the page aborts the request.
   */
  static askPassbolt(requestType, options) {
    return new Promise((resolve, reject) => {
      const signal = options.signal;
      const answerTimeout = PasskeyPagePatchService.getAnswerTimeout(options);
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const channel = new MessageChannel();
      const port = channel.port1;
      // Aborting it removes the abort listener, which cannot throw even when the signal is not an AbortSignal.
      const listening = new AbortController();
      let timer = null;

      const finish = (settle) => {
        clearTimeout(timer);
        port.close();
        listening.abort();
        settle();
      };
      // Tells the bridge to drop the request, so the background stops working on it.
      const cancel = (settle) => {
        port.postMessage({ type: PASSKEY_CANCEL_TYPE });
        finish(settle);
      };
      const onAbort = () => cancel(() => reject(signal.reason));
      const waitForAck = (slicesLeft) => {
        timer = setTimeout(() => (slicesLeft > 1 ? waitForAck(slicesLeft - 1) : cancel(resolve)), ACK_WAIT_SLICE_MS);
      };

      port.onmessage = (event) => {
        if (event.data?.result?.action === PASSKEY_ACTION.RECEIVED) {
          clearTimeout(timer);
          // A conditional request waits for the user as long as the page keeps it.
          if (answerTimeout !== null) {
            timer = setTimeout(() => cancel(resolve), answerTimeout);
          }
          return;
        }
        // Passbolt only steps aside for now: any final answer hands the call back to the browser.
        finish(resolve);
      };
      waitForAck(ACK_WAIT_SLICES);
      try {
        signal?.addEventListener("abort", onAbort, { signal: listening.signal });
        const request = {
          type: PASSKEY_REQUEST_TYPE,
          version: PASSKEY_PROTOCOL_VERSION,
          requestType: requestType,
          mediation: options.mediation,
          publicKey: options.publicKey,
        };
        window.postMessage(request, window.location.origin, [channel.port2]);
      } catch {
        // The options cannot be cloned (DataCloneError), or the signal is not an AbortSignal: the browser decides.
        finish(resolve);
      }
    });
  }

  /**
   * How long the hook waits for the final answer once the bridge received the request.
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {number|null} The delay in milliseconds, null for a conditional request.
   */
  static getAnswerTimeout(options) {
    if (options.mediation === "conditional") {
      return null;
    }
    const timeout = options.publicKey.timeout;
    if (!Number.isFinite(timeout)) {
      return DEFAULT_ANSWER_TIMEOUT_MS;
    }
    return Math.min(Math.max(timeout, MIN_ANSWER_TIMEOUT_MS), MAX_ANSWER_TIMEOUT_MS);
  }

  /**
   * Whether passbolt serves this kind of passkey call: a mediation passbolt serves, no ui mode and no other credential
   * type asked for.
   * @param {string} requestType "create" or "get"
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {boolean}
   */
  static isServedByPassbolt(requestType, options) {
    return (
      SERVED_MEDIATIONS[requestType].includes(options.mediation) &&
      options.publicKey.uiMode === undefined &&
      Object.keys(options).every((member) => SERVED_OPTION_MEMBERS.includes(member) || options[member] === undefined)
    );
  }

  /**
   * Wrap the browser's create or get: passkey calls go to passbolt first, the others straight to the browser.
   * @param {Function} original The browser's own create or get.
   * @param {string} requestType "create" or "get"
   * @returns {Function}
   */
  static hook(original, requestType) {
    return function (options) {
      /*
       * Calls the background could not judge go straight to the browser: no publicKey, an insecure context or an
       * opaque origin. Only a shortcut: the page can redefine these, and the background makes the real check from the
       * sender the browser gives it.
       */
      if (!options?.publicKey || !window.isSecureContext || window.origin === "null") {
        return original.call(this, options);
      }
      if (!PasskeyPagePatchService.isServedByPassbolt(requestType, options)) {
        return original.call(this, options);
      }
      return PasskeyPagePatchService.askPassbolt(requestType, options).then(() => original.call(this, options));
    };
  }
}

export default PasskeyPagePatchService;
