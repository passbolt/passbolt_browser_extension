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
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_REQUEST_TYPES,
} from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyStepAsideError from "../../../background_page/error/passkeyStepAsideError";
import PasskeyBridgeChannelContentScriptService from "../service/passkey/passkeyBridgeChannelContentScriptService";
import PasskeyBridgeContentScriptService from "../service/passkey/passkeyBridgeContentScriptService";
import PasskeyRequestSerializer from "../service/passkey/passkeyRequestSerializer";

/**
 * Relays one passkey request of the patch to the background, and answers the patch on the channel of the request.
 */
class RelayPasskeyRequestContentScriptController {
  /**
   * Wrapper of exec function to answer the patch on the channel of its request. Steps aside on any error. Window
   * messages that are not the patch's requests get no answer.
   * @param {MessageEvent} event The window message posted by the patch, or by any script of the page.
   * @returns {Promise<void>}
   */
  async _exec(event) {
    const channel = PasskeyBridgeChannelContentScriptService.open(event);
    if (!channel) {
      return;
    }

    try {
      const answer = await this.exec(event.data, channel.signal, () => channel.notifyTaken());
      if (answer) {
        channel.postAnswer(answer);
      }
    } catch {
      // The request is not well formed, or relaying it failed: not logged, the error may carry data written by the page.
      channel.stepAside();
    }
  }

  /**
   * Check the request, then relay it to the background.
   * @param {object} data The request the patch posted, still changeable by the page.
   * @param {AbortSignal} signal Aborted when the patch cancels the request.
   * @param {Function} onTaken Called when passbolt shows the request to the user.
   * @returns {Promise<{success: boolean, result: object}|null>} The answer for the patch, null when it cancelled.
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
