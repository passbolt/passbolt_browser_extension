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
 * The site asked not to register a passkey for an account passbolt already holds one for: one of its excluded
 * credentials is a passkey of the user.
 */
class PasskeyCredentialExcludedError extends Error {
  constructor(message) {
    message = message || "A passkey for this account is already saved in passbolt.";
    super(message);
    this.name = "PasskeyCredentialExcludedError";
  }
}

export default PasskeyCredentialExcludedError;
