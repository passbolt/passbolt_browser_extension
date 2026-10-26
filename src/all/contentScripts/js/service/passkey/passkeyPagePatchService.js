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

/** How long the hook waits for the bridge to say it received the request. */
const ACK_TIMEOUT_MS = 500;

/** How long the hook waits for the final answer: the top of the WebAuthn recommended timeout range. */
const ANSWER_TIMEOUT_MS = 10 * 60 * 1000;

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
      const waitAtMost = (delay) => {
        clearTimeout(timer);
        timer = setTimeout(() => cancel(resolve), delay);
      };

      port.onmessage = (event) => {
        if (event.data?.result?.action === PASSKEY_ACTION.RECEIVED) {
          waitAtMost(ANSWER_TIMEOUT_MS);
          return;
        }
        // Passbolt only steps aside for now: any final answer hands the call back to the browser.
        finish(resolve);
      };
      waitAtMost(ACK_TIMEOUT_MS);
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
      return PasskeyPagePatchService.askPassbolt(requestType, options).then(() => original.call(this, options));
    };
  }
}

export default PasskeyPagePatchService;
