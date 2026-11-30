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
import { PASSKEY_MAX_REQUEST_SIZE, PASSKEY_PROTOCOL_VERSION, PASSKEY_REQUEST_TYPE } from "./passkeyBridgeProtocol";

/**
 * A passkey sign-in request, as the hook posts it and the bridge relays it.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyRequestDto = (data = {}) => ({
  type: PASSKEY_REQUEST_TYPE,
  version: PASSKEY_PROTOCOL_VERSION,
  requestType: "get",
  mediation: "conditional",
  publicKey: { rpId: "webauthn.io" },
  ...data,
});

/**
 * A request whose JSON form has exactly the given length, the bytes of its challenge filling the space.
 * @param {number} length The length of the message in characters of its JSON form, one over the limit by default.
 * @returns {object}
 */
export const oversizedBridgeRequest = (length = PASSKEY_MAX_REQUEST_SIZE + 1) => {
  const request = defaultPasskeyRequestDto({ publicKey: { rpId: "webauthn.io", challenge: { $bytes: "" } } });
  request.publicKey.challenge.$bytes = "A".repeat(length - JSON.stringify(request).length);
  return request;
};

/**
 * A runtime port, as chrome.runtime.connect returns it or the background receives it, with a way to make the other
 * side send a message or disconnect.
 * @param {object} data The port's name and sender.
 * @returns {object}
 */
export const mockRuntimePort = ({ name, sender } = {}) => {
  const messageListeners = [];
  const disconnectListeners = [];
  return {
    name: name,
    sender: sender,
    postMessage: jest.fn(),
    disconnect: jest.fn(),
    onMessage: {
      addListener: jest.fn((listener) => messageListeners.push(listener)),
      removeListener: jest.fn((listener) => messageListeners.splice(messageListeners.indexOf(listener), 1)),
    },
    onDisconnect: { addListener: jest.fn((listener) => disconnectListeners.push(listener)) },
    emitMessage: async (message) => {
      for (const listener of [...messageListeners]) {
        await listener(message);
      }
    },
    emitDisconnect: () => {
      for (const listener of disconnectListeners) {
        listener();
      }
    },
  };
};

/**
 * The data of a passkey sign-in request, as the patch sends it on the channel.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyChannelRequestData = (data = {}) => {
  const { requestType, mediation, publicKey } = defaultPasskeyRequestDto();
  return { requestType, mediation, publicKey, ...data };
};

/**
 * Let the messages already posted on the channel's ports arrive, and what they settle run. Node delivers them on the
 * event loop, not on a timer.
 * @returns {Promise<void>}
 */
export const flushPortMessages = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};
