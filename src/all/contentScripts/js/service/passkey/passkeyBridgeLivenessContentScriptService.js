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
import { PASSKEY_BRIDGE_GUARD_KEY } from "../../../../common/passkey/passkeyBridgeProtocol";

/**
 * Keeps one live passkey bridge per document. Open tabs get the bridge again when the passkey scripts are registered
 * anew, and Chrome keeps the bridge of the previous extension context running after an update or reload. It uses
 * chrome.* and no node_modules, so the bridge bundle stays small and free of the browser polyfill.
 */
class PasskeyBridgeLivenessContentScriptService {
  constructor() {
    /**
     * The runtime of this bridge's extension context: its id goes away with the context.
     * @type {object|undefined}
     */
    this.runtime = globalThis.chrome?.runtime;
  }

  /**
   * Whether the extension context of this bridge is still there.
   * @returns {boolean}
   */
  isAlive() {
    return Boolean(this.runtime?.id);
  }

  /**
   * Take the document for this bridge, unless a live bridge already serves it. The guard is on the ISOLATED world
   * global, which the page cannot reach; a bridge left behind by a previous extension context never blocks this one.
   * @returns {boolean} Whether this bridge serves the document.
   */
  claim() {
    const guard = Symbol.for(PASSKEY_BRIDGE_GUARD_KEY);
    if (globalThis[guard]?.isAlive()) {
      return false;
    }
    globalThis[guard] = this;
    return true;
  }
}

export default new PasskeyBridgeLivenessContentScriptService();
