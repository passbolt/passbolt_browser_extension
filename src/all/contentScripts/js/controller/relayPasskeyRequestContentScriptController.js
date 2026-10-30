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
  PASSKEY_CANCEL_TYPE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_REQUEST_TYPES,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyStepAsideError from "../../../background_page/error/passkeyStepAsideError";
import PasskeyBridgeContentScriptService from "../service/passkey/passkeyBridgeContentScriptService";
import PasskeyRequestSerializer from "../service/passkey/passkeyRequestSerializer";

/**
 * Relays one passkey request of the hook to the background, and answers the hook on the port it transferred.
 */
class RelayPasskeyRequestContentScriptController {
  /**
   * Wrapper of exec function to answer the hook on its port. Steps aside on any error. Window messages that are not
   * the hook's requests get no answer.
   * @param {MessageEvent} event The window message posted by the hook, or by any script of the page.
   * @returns {Promise<void>}
   */
  async _exec(event) {
    if (!isHookRequest(event)) {
      return;
    }
    const hookPort = event.ports[0];
    const cancelled = new AbortController();
    hookPort.onmessage = (hookEvent) => {
      if (hookEvent.data?.type === PASSKEY_CANCEL_TYPE) {
        cancelled.abort();
      }
    };
    hookPort.postMessage(PASSKEY_RECEIVED_ANSWER);
    let answer;
    try {
      answer = await this.exec(event.data, cancelled.signal, () => hookPort.postMessage(PASSKEY_TAKEN_ANSWER));
    } catch {
      // The request is not well formed: not logged, it is written by the page.
      answer = PASSKEY_STEP_ASIDE_ANSWER;
    }
    if (answer) {
      hookPort.postMessage(answer);
    }
  }

  /**
   * Check the request, then relay it to the background.
   * @param {object} data The request the hook posted, still changeable by the page.
   * @param {AbortSignal} signal Aborted when the hook cancels the request.
   * @param {Function} onTaken Called when passbolt shows the request to the user.
   * @returns {Promise<{success: boolean, result: object}|null>} The answer for the hook, null when it cancelled.
   * @throws {PasskeyStepAsideError} When the request is not well formed.
   */
  async exec(data, signal, onTaken) {
    // Every later check and read uses the copy, which the page cannot change. Throws when not plain data or too big.
    const request = PasskeyRequestSerializer.copy(data);
    if (!isWellFormedRequest(request)) {
      throw new PasskeyStepAsideError("The passkey request is not well formed.");
    }
    return PasskeyBridgeContentScriptService.relay(request, signal, onTaken);
  }
}

/**
 * Whether the message is a passkey request the hook posted to this window, with exactly one MessagePort to answer
 * on. It proves nothing about who wrote it: the background takes the origin from the port's sender, never from the
 * message. A page can dispatch its own MessageEvent with any source, origin and ports: only the browser's events are
 * trusted.
 * @param {MessageEvent} event The window message.
 * @returns {boolean}
 */
function isHookRequest(event) {
  if (event.isTrusted !== true || event.source !== window || event.ports?.length !== 1) {
    return false;
  }
  // Compare with location.origin, never window.origin: window.origin is "null" in a sandboxed document and would match.
  if (event.origin !== window.location.origin || event.data?.type !== PASSKEY_REQUEST_TYPE) {
    return false;
  }
  // instanceof can fail across the Firefox Xray boundary, where the tag still tells the type.
  const port = event.ports[0];
  return port instanceof MessagePort || Object.prototype.toString.call(port) === "[object MessagePort]";
}

/**
 * Whether the copied request has the type, version and request type of a passkey request.
 * @param {*} request The copied request.
 * @returns {boolean}
 */
function isWellFormedRequest(request) {
  return (
    request?.type === PASSKEY_REQUEST_TYPE &&
    request.version === PASSKEY_PROTOCOL_VERSION &&
    PASSKEY_REQUEST_TYPES.includes(request.requestType)
  );
}

export default RelayPasskeyRequestContentScriptController;
