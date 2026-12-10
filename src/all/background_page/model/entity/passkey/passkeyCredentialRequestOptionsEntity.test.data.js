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
import { toBridgeBytes, toBridgeDescriptors, toBridgeExtensions } from "./abstractPasskeyOptionsEntity.test.data";

/**
 * The public key options of a get() call on https://www.example.com, bytes as the passkey bridge relays them.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyCredentialRequestOptionsDto = (data = {}) => ({
  // 32 bytes
  challenge: { $bytes: "Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtMTI" },
  rpId: "example.com",
  allowCredentials: [{ type: "public-key", id: { $bytes: "AAECAwQFBgcICQoLDA0ODw" } }],
  userVerification: "required",
  ...data,
});

/**
 * Turn the PublicKeyCredentialRequestOptionsJSON a relying party library generates into the options the passkey
 * bridge relays, as if the page had called get() with them.
 * @param {object} optionsJson The options, bytes in base64url.
 * @returns {object}
 */
export const relyingPartyRequestOptionsToBridgeDto = (optionsJson) => ({
  ...optionsJson,
  challenge: toBridgeBytes(optionsJson.challenge),
  allowCredentials: toBridgeDescriptors(optionsJson.allowCredentials),
  extensions: toBridgeExtensions(optionsJson.extensions),
});
