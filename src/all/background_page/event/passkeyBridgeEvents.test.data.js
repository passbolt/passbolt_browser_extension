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
import { PASSKEY_BRIDGE_PORT_NAME } from "../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto, mockRuntimePort } from "../../common/passkey/passkeyBridgeProtocol.test.data";

/**
 * A request whose page-written fields all claim it comes from another origin.
 * @param {string} origin The origin the message claims.
 * @returns {object}
 */
export const defaultBridgeRequestClaimingOrigin = (origin) =>
  defaultPasskeyRequestDto({
    origin: origin,
    sender: { origin: origin },
    publicKey: { rpId: new URL(origin).hostname },
  });

/**
 * The sender of a port opened by the passkey bridge in the top frame of https://webauthn.io, in tab 42.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultBridgeSender = (data = {}) => ({
  id: "passbolt-extension-id",
  url: "https://webauthn.io/",
  origin: "https://webauthn.io",
  frameId: 0,
  tab: { id: 42, url: "https://webauthn.io/" },
  ...data,
});

/**
 * The sender of a port opened by the passkey bridge in the top frame of a page on the given origin.
 * @param {string} origin The origin of the page.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const senderOnOrigin = (origin, data = {}) =>
  defaultBridgeSender({ origin: origin, url: `${origin}/`, tab: { id: 42, url: `${origin}/` }, ...data });

/**
 * The sender of a port opened by the passkey bridge in the top frame of https://webauthn.io, in the given tab.
 * @param {number} tabId The id of the tab.
 * @returns {object}
 */
export const senderInTab = (tabId) => defaultBridgeSender({ tab: { id: tabId, url: "https://webauthn.io/" } });

/**
 * A runtime port opened by the passkey bridge.
 * @param {object} sender The port's sender.
 * @returns {object}
 */
export const mockBridgePort = (sender = defaultBridgeSender()) =>
  mockRuntimePort({ name: PASSKEY_BRIDGE_PORT_NAME, sender: sender });
