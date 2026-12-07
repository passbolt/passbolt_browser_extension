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
 * @since         5.13.0
 */

/**
 * Build default local storage metadata.
 * @param {object} [data={}] Data to override
 * @returns {object}
 */
export const defaultLocalStorageMetadataDto = (data = {}) => ({
  last_updated: "2026-06-06T14:59:11+00:00",
  signature: "-----BEGIN PGP SIGNATURE-----\n\nwsBzBAABCgAnBYJpJQ==\n=abcd\n-----END PGP SIGNATURE-----",
  ...data,
});
