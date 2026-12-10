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
import { PASSKEY_PROTOCOL_VERSION, PASSKEY_REQUEST_TYPE } from "../../../../common/passkey/passkeyBridgeProtocol";

/**
 * A create request as the hook posts it, with its bytes in each of the shapes a page can use.
 * @returns {object}
 */
export const hookCreateRequestWithBytes = () => ({
  type: PASSKEY_REQUEST_TYPE,
  version: PASSKEY_PROTOCOL_VERSION,
  requestType: "create",
  mediation: undefined,
  publicKey: {
    challenge: new Uint8Array([1, 2, 3, 4]).buffer,
    rp: { id: "localhost", name: "Localhost" },
    user: { id: new Uint8Array([250, 251, 252]), name: "ada", displayName: "Ada" },
    pubKeyCredParams: [
      { type: "public-key", alg: -7 },
      { type: "public-key", alg: -257 },
    ],
    excludeCredentials: [{ type: "public-key", id: new DataView(new Uint8Array([255, 254, 253, 252]).buffer, 1, 2) }],
    timeout: 60000,
    extensions: { credProps: true },
  },
});

/**
 * A get request as the hook posts it, with the deepest structure WebAuthn defines: PRF inputs per credential.
 * @returns {object}
 */
export const hookGetRequestWithPrfByCredential = () => ({
  type: PASSKEY_REQUEST_TYPE,
  version: PASSKEY_PROTOCOL_VERSION,
  requestType: "get",
  mediation: "optional",
  publicKey: {
    challenge: new Uint8Array([1, 2, 3, 4]),
    extensions: {
      prf: {
        evalByCredential: {
          AQID: { first: new Uint8Array([5]), second: new Uint8Array([6]) },
        },
      },
    },
  },
});

/**
 * An object nested the given number of levels deep, counting itself.
 * @param {number} depth The nesting levels.
 * @returns {object}
 */
export const nestedObject = (depth) => {
  let object = { leaf: true };
  for (let level = 1; level < depth; level++) {
    object = { child: object };
  }
  return object;
};

/**
 * A table whose rows are all the same array: small to clone, as the clone keeps the shared reference, but it copies to
 * rows times columns values.
 * @param {number} rows The rows of the table.
 * @param {number} columns The values in each row.
 * @returns {Array<Array<number>>}
 */
export const tableOfSharedRows = (rows, columns) => {
  const row = [];
  for (let column = 0; column < columns; column++) {
    row.push(0);
  }
  const table = [];
  for (let index = 0; index < rows; index++) {
    table.push(row);
  }
  return table;
};

/**
 * Requests whose values fit the per-value budget of the copy but whose JSON form is far bigger than the limit.
 * @returns {Array<[string, object]>}
 */
export const requestsLongerInJsonThanTheirValues = () => [
  ["131000 numbers of the largest magnitude", { publicKey: { values: listOf(131000, () => -Number.MAX_VALUE) } }],
  ["131000 empty byte arrays", { publicKey: { values: listOf(131000, () => new Uint8Array(0)) } }],
  ["131000 nulls", { publicKey: { values: listOf(131000, () => null) } }],
];

/**
 * A list of the given number of values.
 * @param {number} count The number of values.
 * @param {function(): *} newValue Makes one value.
 * @returns {Array<*>}
 */
const listOf = (count, newValue) => {
  const list = [];
  for (let index = 0; index < count; index++) {
    list.push(newValue());
  }
  return list;
};
