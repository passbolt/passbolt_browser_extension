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
 * @since         5.19.0
 */
import { v5 as uuidv5 } from "uuid";

/**
 * The namespace of the account id uuid v5.
 * Keep this module free of other dependencies, it is bundled in the theme stylesheet script loaded by every page.
 */
const UUID_PASSBOLT_NAMESPACE = "d5447ca1-950f-459d-8b20-86ddfdd0f922";

/**
 * Generate the account id, a uuid v5 based on the account domain and user id.
 * @param {string} domain The account domain
 * @param {string} userId The account user id
 * @returns {string}
 */
export const generateAccountId = (domain, userId) => uuidv5(`${domain}${userId}`, UUID_PASSBOLT_NAMESPACE);
