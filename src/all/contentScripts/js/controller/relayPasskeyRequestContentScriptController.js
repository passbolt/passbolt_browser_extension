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
import { PASSKEY_REQUEST_TYPES } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyStepAsideError from "../../../background_page/error/passkeyStepAsideError";
import PasskeyBridgeContentScriptService from "../service/passkey/passkeyBridgeContentScriptService";
import PasskeyRequestSerializer from "../service/passkey/passkeyRequestSerializer";

/**
 * Relays one passkey request of the patch to the background, and answers the patch on the channel.
 */
class RelayPasskeyRequestContentScriptController {
  /**
   * @constructor
   * @param {PasskeyBridgeChannelContentScriptService} channel The bridge's end of the channel with the patch.
   * @param {string} messageId The id the patch gave the request.
   * @param {AbortSignal} signal Aborted when the patch cancels the request.
   */
  constructor(channel, messageId, signal) {
    this.channel = channel;
    this.messageId = messageId;
    this.signal = signal;
    this.bridgeService = PasskeyBridgeContentScriptService;
  }

  /**
   * Controller executor: answers the patch on the channel, or tells it to step aside on any error.
   * @param {object} data The request the patch sent, still written by the page.
   * @returns {Promise<void>}
   */
  async _exec(data) {
    try {
      const answer = await this.exec(data);
      this.channel.postAnswer(this.messageId, answer);
    } catch {
      // The request is not well formed, or relaying it failed: not logged, the error may carry data written by the page.
      this.channel.stepAside(this.messageId);
    }
  }

  /**
   * Check the request, then relay it to the background.
   * @param {object} data The request the patch sent, still written by the page.
   * @returns {Promise<{success: boolean, error: object, data: object}|null>} The answer for the patch, in the fields of
   *   the channel's envelope; null when there is none to give.
   * @throws {PasskeyStepAsideError} When the request is not well formed.
   */
  async exec(data) {
    // Every later check and read uses the copy, which the page cannot change. Throws when not plain data or too big.
    const request = PasskeyRequestSerializer.copy(data);
    if (!PASSKEY_REQUEST_TYPES.includes(request?.requestType)) {
      throw new PasskeyStepAsideError("The passkey request is not well formed.");
    }

    return this.bridgeService.relay(request, this.signal, () => this.channel.notifyTaken(this.messageId));
  }
}

export default RelayPasskeyRequestContentScriptController;
