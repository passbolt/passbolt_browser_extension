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
import { defaultPasskeyRequestDto } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

/**
 * The window message event the bridge receives when the patch posts a request.
 * @param {MessagePort} patchPort The port the patch transferred with the request.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPatchMessageEvent = (patchPort, data = {}) => ({
  isTrusted: true,
  source: window,
  origin: "https://localhost",
  data: defaultPasskeyRequestDto(),
  ports: [patchPort],
  ...data,
});
