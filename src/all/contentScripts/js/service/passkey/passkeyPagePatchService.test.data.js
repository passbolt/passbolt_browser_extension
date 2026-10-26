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

/**
 * The options a page passes to navigator.credentials.get for a passkey sign-in.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyGetOptions = (data = {}) => ({
  publicKey: {
    challenge: new Uint8Array([1, 2, 3, 4]),
    rpId: "localhost",
  },
  ...data,
});

/**
 * The options a page passes to navigator.credentials.create for a passkey registration.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeyCreateOptions = (data = {}) => ({
  publicKey: {
    challenge: new Uint8Array([1, 2, 3, 4]),
    rp: { id: "localhost", name: "Localhost" },
    user: { id: new Uint8Array([5, 6]), name: "ada", displayName: "Ada" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  },
  ...data,
});
