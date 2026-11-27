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
import { PASSKEY_CHANNEL_EVENT } from "./passkeyBridgeProtocol";

const CHANNEL_EVENTS = Object.values(PASSKEY_CHANNEL_EVENT);

/**
 * The envelope of every message on the channel between the patch and the bridge: the messaging fields at the root,
 * the payload in data. Shared by both ends, without node_modules, so the patch and the bridge bundles stay small.
 */
class PasskeyChannelEnvelope {
  /**
   * Build the envelope of a message.
   * @param {string} messageId The id the patch gave the request the message belongs to.
   * @param {string} event The event (see PASSKEY_CHANNEL_EVENT).
   * @param {object} [fields] The other fields.
   * @param {boolean} [fields.success=true] Whether the message reports a success.
   * @param {{name: string}|null} [fields.error=null] The error, when it does not.
   * @param {object|null} [fields.data=null] The payload.
   * @returns {{messageId: string, event: string, success: boolean, error: ({name: string}|null), data: (object|null)}}
   */
  static build(messageId, event, { success = true, error = null, data = null } = {}) {
    return { messageId, event, success, error, data };
  }

  /**
   * Whether a message received on the channel is a well formed envelope. It proves nothing about who wrote it: the page
   * can write on the channel too, so the handler of the event still checks the payload.
   * @param {*} message The message.
   * @returns {boolean}
   */
  static isValid(message) {
    if (!isPlainObject(message)) {
      return false;
    }

    const { messageId, event, success, error, data } = message;
    if (typeof messageId !== "string" || messageId.length === 0 || !CHANNEL_EVENTS.includes(event)) {
      return false;
    }

    if (typeof success !== "boolean") {
      return false;
    }

    const isErrorValid = error === null || (isPlainObject(error) && typeof error.name === "string");
    return isErrorValid && (data === null || isPlainObject(data));
  }
}

/**
 * Whether the value is an object, and not an array.
 * @param {*} value The value.
 * @returns {boolean}
 */
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export default PasskeyChannelEnvelope;
