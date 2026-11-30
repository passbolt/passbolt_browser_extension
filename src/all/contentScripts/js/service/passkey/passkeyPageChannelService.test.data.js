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
 * @since         5.19.0
 */
import { PASSKEY_CHANNEL_EVENT } from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyGetOptions } from "./passkeyPagePatchService.test.data";

/**
 * Offer a channel to the patch, as the bridge does. The messages of the patch on it are collected. They come through
 * a real MessageChannel, so Node builds them in its own realm: compare them with toEqual, as toStrictEqual also
 * compares their prototype. Closing the returned port closes the channel.
 * @returns {{port: MessagePort, messages: Array<object>, isTaken: boolean}} The bridge's port of the channel, the
 *   patch's messages, and whether the patch took the offer.
 */
export const offerChannelAsTheBridge = () => {
  const channel = new MessageChannel();
  const messages = [];
  channel.port1.onmessage = (event) => messages.push(event.data);
  const offer = new MessageEvent(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, { ports: [channel.port2], cancelable: true });
  const isTaken = !window.dispatchEvent(offer);
  return { port: channel.port1, messages, isTaken };
};

/**
 * A request as the ceremony service sends it.
 * @param {object} [data] Fields to override.
 * @returns {object}
 */
export const defaultRequest = (data = {}) => ({
  requestType: "get",
  mediation: undefined,
  publicKey: defaultPasskeyGetOptions().publicKey,
  ...data,
});

/**
 * How a request to passbolt ended, as the channel service resolves it.
 * @param {string} outcome The outcome.
 * @param {object} [data] Fields to override.
 * @returns {object}
 */
export const requestOutcome = (outcome, data = {}) => ({
  outcome,
  credential: null,
  errorName: null,
  taken: false,
  answerDeadline: null,
  ...data,
});
