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
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
} from "../../../common/passkey/passkeyBridgeProtocol";
import RelayPasskeyRequestContentScriptController from "../controller/relayPasskeyRequestContentScriptController";
import PasskeyBridgeChannelContentScriptService from "../service/passkey/passkeyBridgeChannelContentScriptService";
import PasskeyBridgeLivenessContentScriptService from "../service/passkey/passkeyBridgeLivenessContentScriptService";

/**
 * Serves the passkey requests of the page patch on the bridge's end of the channel, unless a live bridge already
 * serves the document. Registered at document_start, next to the patch: the page's scripts may see the channel too
 * (see PasskeyBridgeChannelContentScriptService::ping).
 */
const listen = function () {
  if (!PasskeyBridgeLivenessContentScriptService.claim()) {
    return;
  }

  const channel = new PasskeyBridgeChannelContentScriptService();
  const relay = async (messageId, data, signal) => {
    // Left behind by a previous extension context: the patch lets the browser handle this request and every later one.
    if (!PasskeyBridgeLivenessContentScriptService.isAlive()) {
      channel.postAnswer(messageId, PASSKEY_CHANNEL_UNAVAILABLE_ANSWER);
      return;
    }

    const controller = new RelayPasskeyRequestContentScriptController(channel, messageId, signal);
    await controller._exec(data);
  };

  channel.on(PASSKEY_CHANNEL_EVENT.CREATE, relay);
  channel.on(PASSKEY_CHANNEL_EVENT.GET, relay);
  channel.open();
};

export const PasskeyBridgeEvents = { listen };
