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
  PASSKEY_ERROR_NAME,
  PASSKEY_HOOK_GUARD_KEY,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyPageCredentialService from "./passkeyPageCredentialService";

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
   * Ask passbolt through the bridge. Resolves without a credential when passbolt steps aside, or when the bridge is
   * silent (extension reloaded, bridge missing), so the page never waits for an answer that will not come.
   * @param {string} requestType "create" or "get"
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<{credential: object|null, taken: boolean, answerDeadline: number|null}>} The credential passbolt
   *   answered in its JSON form, whether passbolt showed the request to the user, and when the wait for the answer
   *   ends (epoch ms, null before the bridge received the request or for a conditional request). Rejects with the abort reason when the page aborts the
   *   request, with passbolt's own DOMException when passbolt refuses it or the user does not answer in time.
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
      let taken = false;
      let answerDeadline = null;

      const finish = (settle) => {
        clearTimeout(timer);
        port.close();
        listening.abort();
        settle();
      };
      const stepAside = () => resolve({ credential: null, taken, answerDeadline });
      // Tells the bridge to drop the request, so the background stops working on it.
      const cancel = (settle) => {
        port.postMessage({ type: PASSKEY_CANCEL_TYPE });
        finish(settle);
      };
      const onAbort = () => cancel(() => reject(signal.reason));
      // Once passbolt showed the request, the page gets passbolt's error, as from any authenticator that timed out.
      const onAnswerTimeout = () =>
        cancel(
          taken
            ? () => reject(new DOMException("The operation timed out.", PASSKEY_ERROR_NAME.NOT_ALLOWED))
            : stepAside,
        );
      const waitForAck = (slicesLeft) => {
        timer = setTimeout(() => (slicesLeft > 1 ? waitForAck(slicesLeft - 1) : cancel(stepAside)), ACK_WAIT_SLICE_MS);
      };

      port.onmessage = (event) => {
        const answer = event.data;
        const action = answer?.result?.action;
        if (action === PASSKEY_ACTION.RECEIVED) {
          clearTimeout(timer);
          // A conditional request waits for the user as long as the page keeps it.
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
          finish(() => reject(PasskeyPagePatchService.toDomException(answer.result?.name)));
          return;
        }
        if (action === PASSKEY_ACTION.ANSWER) {
          finish(() => resolve({ credential: answer.result.credential, taken, answerDeadline }));
          return;
        }
        finish(stepAside);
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
        finish(stepAside);
      }
    });
  }

  /**
   * The DOMException of an error passbolt answered: InvalidStateError when the site excludes a passkey the user
   * holds, NotAllowedError otherwise, as the page cannot tell the other failures apart (WebAuthn 6.3.2).
   * @param {string} name The error name passbolt answered.
   * @returns {DOMException}
   */
  static toDomException(name) {
    if (name === PASSKEY_ERROR_NAME.INVALID_STATE) {
      return new DOMException("The authenticator already holds a credential of this account.", name);
    }
    return new DOMException("The operation either timed out or was not allowed.", PASSKEY_ERROR_NAME.NOT_ALLOWED);
  }

  /**
   * Wait until the tab has the focus again, at most until the answer deadline; the browser then decides. The browser
   * refuses a WebAuthn call while passbolt's window holds the focus. The hook runs in the top document only, which has
   * the focus wherever the focus sits in the tab.
   * @param {AbortSignal} [signal] The page's signal of the request.
   * @param {number|null} answerDeadline When the wait for the answer ends (epoch ms), null for no end.
   * @returns {Promise<void>} Rejects with the abort reason when the page aborts the request meanwhile.
   */
  static waitForFocus(signal, answerDeadline) {
    if (document.hasFocus()) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      // Aborting it removes the listeners.
      const waiting = new AbortController();
      let timer = null;
      const finish = (settle) => {
        clearTimeout(timer);
        waiting.abort();
        settle();
      };
      window.addEventListener("focus", () => finish(resolve), { once: true, signal: waiting.signal });
      signal?.addEventListener("abort", () => finish(() => reject(signal.reason)), {
        once: true,
        signal: waiting.signal,
      });
      if (answerDeadline !== null) {
        timer = setTimeout(() => finish(resolve), Math.max(answerDeadline - Date.now(), 0));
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
   * Run a conditional get with passbolt and the browser side by side: the user picks a passkey from passbolt's in-form
   * menu or from the browser's autofill, and the first answer ends the other request. While passbolt holds the request,
   * a rejection of the browser's request waits: it settles the page's request only once passbolt steps aside.
   * @param {Function} original The browser's own get.
   * @param {CredentialsContainer} credentials The container the page called get on.
   * @param {CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<PublicKeyCredential>}
   */
  static getConditionally(original, credentials, options) {
    const signal = options.signal;
    // Aborted when the page's request settles, so the request that did not answer ends.
    const ending = new AbortController();
    try {
      signal?.addEventListener("abort", () => ending.abort(signal.reason), { signal: ending.signal });
    } catch {
      // The signal is not an AbortSignal: the browser decides.
      return original.call(credentials, options);
    }
    if (signal?.aborted) {
      ending.abort(signal.reason);
    }
    const linkedOptions = { mediation: options.mediation, publicKey: options.publicKey, signal: ending.signal };
    return new Promise((resolve, reject) => {
      let isPassboltPending = true;
      let settleAsBrowser = null;
      const finish = (settle) => {
        ending.abort();
        settle();
      };
      const runBrowserRequest = async () => {
        try {
          const credential = await original.call(credentials, linkedOptions);
          finish(() => resolve(credential));
        } catch (error) {
          settleAsBrowser = () => reject(error);
          // Once passbolt answered, the rejection for the abort (Safari: NotAllowedError) changes nothing.
          if (!isPassboltPending) {
            finish(settleAsBrowser);
          }
        }
      };
      const runPassboltRequest = async () => {
        try {
          const { credential } = await PasskeyPagePatchService.askPassbolt("get", linkedOptions);
          isPassboltPending = false;
          if (credential) {
            finish(() => resolve(PasskeyPageCredentialService.fromAuthenticationJson(credential)));
          } else if (settleAsBrowser) {
            finish(settleAsBrowser);
          }
        } catch (error) {
          finish(() => reject(error));
        }
      };
      runBrowserRequest();
      runPassboltRequest();
    });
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
      if (options.mediation === "conditional") {
        return PasskeyPagePatchService.getConditionally(original, this, options);
      }
      return PasskeyPagePatchService.askPassbolt(requestType, options).then(
        async ({ credential, taken, answerDeadline }) => {
          if (credential) {
            return requestType === "create"
              ? PasskeyPageCredentialService.fromRegistrationJson(credential)
              : PasskeyPageCredentialService.fromAuthenticationJson(credential);
          }
          // The browser handles the request; its own dialog needs the focus passbolt's window may still hold.
          if (taken) {
            await PasskeyPagePatchService.waitForFocus(options.signal, answerDeadline);
          }
          return original.call(this, options);
        },
      );
    };
  }
}

export default PasskeyPagePatchService;
