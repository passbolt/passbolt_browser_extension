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
 * A stored passkey cannot be used: its secret is not bound to the site, or its key material is not valid.
 */
class PasskeyCredentialUnavailableError extends Error {
  constructor(message) {
    message = message || "The passkey cannot be used.";
    super(message);
    this.name = "PasskeyCredentialUnavailableError";
  }
}

export default PasskeyCredentialUnavailableError;
