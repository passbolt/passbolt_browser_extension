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
import { v4 as uuidv4 } from "uuid";

/**
 * Returns an account setting DTO of the passkey verification preference, as the API serves it.
 * @param {object} data
 * @returns {object}
 */
export const passkeyVerificationAccountSettingDto = (data = {}) => ({
  id: uuidv4(),
  user_id: uuidv4(),
  property_id: uuidv4(),
  property: "passkey_verification",
  value: "strict",
  created: "2026-11-16T10:00:00+00:00",
  modified: "2026-11-16T10:00:00+00:00",
  ...data,
});
