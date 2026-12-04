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
 * Listens to the port the passkey bridge opens for a passkey request.
 * @param {Port} port The runtime port the bridge opened.
 */
const listen = function (port) {
  PasskeyBridgePortService.onRequest(port, async (message) => {
    const controller = new PasskeyRequestController(port);
    await controller._exec(message);
  });
};

export const PasskeyBridgeEvents = { listen };
