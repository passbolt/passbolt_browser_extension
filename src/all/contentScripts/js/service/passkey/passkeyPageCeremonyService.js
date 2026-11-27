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
import { PASSKEY_ERROR_NAME } from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyPageCredentialService from "./passkeyPageCredentialService";
import { PASSKEY_PAGE_REQUEST_OUTCOME } from "./passkeyPageChannelService";

/**
 * How long the page waits for passbolt's final answer: the page's timeout within the WebAuthn recommended range, 5
 * minutes when it gives none. Chromium does not end a ceremony before 3 minutes.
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
 * Handles the create and get calls the page makes on navigator.credentials. Runs in the page MAIN world. Passbolt
 * serves the passkey calls it supports, through the channel service; every other call goes to the browser.
 */
class PasskeyPageCeremonyService {
  /**
   * @constructor
   * @param {PasskeyPageChannelService} channelService The service carrying the requests to the bridge.
   */
  constructor(channelService) {
    this.channelService = channelService;
  }

  /**
   * Handle a create call of the page.
   * @param {Function} original The browser's own create.
   * @param {CredentialsContainer} credentials The container the page called create on.
   * @param {CredentialCreationOptions} options The options the page passed.
   * @returns {Promise<PublicKeyCredential>|*} What passbolt or the browser answers.
   */
  create(original, credentials, options) {
    return this.handle("create", original, credentials, options);
  }

  /**
   * Handle a get call of the page.
   * @param {Function} original The browser's own get.
   * @param {CredentialsContainer} credentials The container the page called get on.
   * @param {CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<PublicKeyCredential>|*} What passbolt or the browser answers.
   */
  get(original, credentials, options) {
    return this.handle("get", original, credentials, options);
  }

  /**
   * Handle a call: passkey calls go to passbolt first, the others straight to the browser.
   * @param {string} requestType "create" or "get"
   * @param {Function} original The browser's own create or get.
   * @param {CredentialsContainer} credentials The container the page called it on.
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<PublicKeyCredential>|*} What passbolt or the browser answers.
   * @private
   */
  handle(requestType, original, credentials, options) {
    /*
     * Calls the background could not judge go straight to the browser: no publicKey, an insecure context or an opaque
     * origin. Only a shortcut: the page can redefine these, and the background makes the real check from the sender
     * the browser gives it.
     */
    if (!options?.publicKey || !window.isSecureContext || window.origin === "null") {
      return original.call(credentials, options);
    }
    if (!PasskeyPageCeremonyService.isServedByPassbolt(requestType, options)) {
      return original.call(credentials, options);
    }
    if (options.mediation === "conditional") {
      return this.getConditionally(original, credentials, options);
    }
    return this.askPassbolt(requestType, options).then(async ({ credential, taken, answerDeadline }) => {
      if (credential) {
        return requestType === "create"
          ? PasskeyPageCredentialService.fromRegistrationJson(credential)
          : PasskeyPageCredentialService.fromAuthenticationJson(credential);
      }
      // The browser handles the request; its own dialog needs the focus passbolt's window may still hold.
      if (taken) {
        await PasskeyPageCeremonyService.waitForFocus(options.signal, answerDeadline);
      }
      return original.call(credentials, options);
    });
  }

  /**
   * Ask passbolt through the channel service. Resolves without a credential when passbolt steps aside.
   * @param {string} requestType "create" or "get"
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<{credential: (object|null), taken: boolean, answerDeadline: (number|null)}>} The credential
   *   passbolt answered in its JSON form, whether passbolt showed the request to the user, and when the wait for the
   *   answer ends (epoch ms, null without a limit). Rejects with the abort reason when the page aborts the request,
   *   with passbolt's own DOMException when passbolt refuses it or the user does not answer in time.
   * @private
   */
  async askPassbolt(requestType, options) {
    const request = { requestType, mediation: options.mediation, publicKey: options.publicKey };
    const answerTimeout = PasskeyPageCeremonyService.getAnswerTimeout(options);
    const { outcome, credential, errorName, taken, answerDeadline } = await this.channelService.request(request, {
      signal: options.signal,
      answerTimeout,
    });
    if (outcome === PASSKEY_PAGE_REQUEST_OUTCOME.FAILED) {
      throw PasskeyPageCeremonyService.toDomException(errorName);
    }
    // Once passbolt showed the request, the page gets passbolt's error, as from any authenticator that timed out.
    if (outcome === PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT && taken) {
      throw new DOMException("The operation timed out.", PASSKEY_ERROR_NAME.NOT_ALLOWED);
    }
    return {
      credential: outcome === PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED ? credential : null,
      taken,
      answerDeadline,
    };
  }

  /**
   * Run a conditional get with passbolt and the browser side by side: the user picks a passkey from passbolt's in-form
   * menu or from the browser's autofill, and the first answer ends the other request. While passbolt holds the request,
   * a rejection of the browser's request waits: it settles the page's request only once passbolt steps aside.
   * @param {Function} original The browser's own get.
   * @param {CredentialsContainer} credentials The container the page called get on.
   * @param {CredentialRequestOptions} options The options the page passed.
   * @returns {Promise<PublicKeyCredential>}
   * @private
   */
  getConditionally(original, credentials, options) {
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
          const { credential } = await this.askPassbolt("get", linkedOptions);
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
   * The DOMException of an error passbolt answered: InvalidStateError when the site excludes a passkey the user
   * holds, NotAllowedError otherwise, as the page cannot tell the other failures apart (WebAuthn 6.3.2).
   * @param {string|null} name The error name passbolt answered.
   * @returns {DOMException}
   * @private
   */
  static toDomException(name) {
    if (name === PASSKEY_ERROR_NAME.INVALID_STATE) {
      return new DOMException("The authenticator already holds a credential of this account.", name);
    }
    return new DOMException("The operation either timed out or was not allowed.", PASSKEY_ERROR_NAME.NOT_ALLOWED);
  }

  /**
   * Wait until the tab has the focus again, at most until the answer deadline; the browser then decides. The browser
   * refuses a WebAuthn call while passbolt's window holds the focus. The patch runs in the top document only, which has
   * the focus wherever the focus sits in the tab.
   * @param {AbortSignal} [signal] The page's signal of the request.
   * @param {number|null} answerDeadline When the wait for the answer ends (epoch ms), null for no end.
   * @returns {Promise<void>} Rejects with the abort reason when the page aborts the request meanwhile.
   * @private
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
   * How long to wait for passbolt's final answer once the bridge received the request.
   * @param {CredentialCreationOptions|CredentialRequestOptions} options The options the page passed.
   * @returns {number|null} The delay in milliseconds, null for a conditional request.
   * @private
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
   * @private
   */
  static isServedByPassbolt(requestType, options) {
    return (
      SERVED_MEDIATIONS[requestType].includes(options.mediation) &&
      options.publicKey.uiMode === undefined &&
      Object.keys(options).every((member) => SERVED_OPTION_MEMBERS.includes(member) || options[member] === undefined)
    );
  }
}

export default PasskeyPageCeremonyService;
