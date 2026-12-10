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
 * Passbolt does not take the passkey request and lets the browser handle it, which applies its own checks and errors.
 */
class PasskeyStepAsideError extends Error {
  constructor(message) {
    message = message || "Passbolt steps aside from the passkey request.";
    super(message);
    this.name = "PasskeyStepAsideError";
  }
}

export default PasskeyStepAsideError;
