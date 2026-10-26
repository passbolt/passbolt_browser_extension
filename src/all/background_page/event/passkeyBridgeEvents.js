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
import PasskeyRequestController from "../controller/passkey/passkeyRequestController";
import PasskeyBridgePortService from "../service/passkey/passkeyBridgePortService";

/**
 * Listens the port the passkey bridge opens for a passkey request. The listener is attached synchronously, as the
 * bridge sends its request right after connecting.
 * @param {Port} port The runtime port the bridge opened.
 */
const listen = function (port) {
  if (!PasskeyBridgePortService.open(port)) {
    return;
  }

  /*
   * Whenever the bridge sends its passkey request, only the first message of the port is answered.
   * @param message {object} The request, written by the page.
   */
  const onRequest = async (message) => {
    port.onMessage.removeListener(onRequest);
    const controller = new PasskeyRequestController(port);
    await controller._exec(message);
  };
  port.onMessage.addListener(onRequest);
};

export const PasskeyBridgeEvents = { listen };
