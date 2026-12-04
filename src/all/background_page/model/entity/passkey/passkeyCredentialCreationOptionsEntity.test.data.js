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
 * The public key options of a create() call on https://www.example.com, bytes as the passkey bridge relays them.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyCredentialCreationOptionsDto = (data = {}) => ({
  rp: { id: "example.com", name: "Example" },
  user: { id: { $bytes: "dXNlci1oYW5kbGUtMQ" }, name: "ada@example.com", displayName: "Ada Lovelace" },
  // 32 bytes
  challenge: { $bytes: "Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtMTI" },
  pubKeyCredParams: [
    { type: "public-key", alg: -8 },
    { type: "public-key", alg: -7 },
    { type: "public-key", alg: -257 },
  ],
  excludeCredentials: [{ type: "public-key", id: { $bytes: "AAECAwQFBgcICQoLDA0ODw" } }],
  authenticatorSelection: { userVerification: "preferred" },
  extensions: { credProps: true },
  ...data,
});

/**
 * Turn the PublicKeyCredentialCreationOptionsJSON a relying party library generates into the options the passkey
 * bridge relays, as if the page had called create() with them.
 * @param {object} optionsJson The options, bytes in base64url.
 * @returns {object}
 */
export const relyingPartyCreationOptionsToBridgeDto = (optionsJson) => ({
  ...optionsJson,
  challenge: toBridgeBytes(optionsJson.challenge),
  user: { ...optionsJson.user, id: toBridgeBytes(optionsJson.user.id) },
  excludeCredentials: toBridgeDescriptors(optionsJson.excludeCredentials),
  extensions: toBridgeExtensions(optionsJson.extensions),
});
