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
import RelayPasskeyRequestContentScriptController from "../controller/relayPasskeyRequestContentScriptController";
import PasskeyBridgeLivenessContentScriptService from "../service/passkey/passkeyBridgeLivenessContentScriptService";

/**
 * Listens to the window messages the passkey hook posts, unless a live bridge already serves the document. Registered
 * at document_start, so it runs before the page's own listeners.
 */
const listen = function () {
  if (!PasskeyBridgeLivenessContentScriptService.claim()) {
    return;
  }
  const listening = new AbortController();
  window.addEventListener(
    "message",
    async (event) => {
      // Left behind by a previous extension context: silent from now on, so it never answers before the live bridge.
      if (!PasskeyBridgeLivenessContentScriptService.isAlive()) {
        listening.abort();
        return;
      }
      const controller = new RelayPasskeyRequestContentScriptController();
      await controller._exec(event);
    },
    { capture: true, signal: listening.signal },
  );
};

export const PasskeyBridgeEvents = { listen };
