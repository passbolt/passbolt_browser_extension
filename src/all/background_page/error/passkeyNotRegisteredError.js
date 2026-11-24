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
 * The site could not register a passkey that passbolt saved, or may have saved: saving it again could store a second
 * passkey for the same account, so the request ends.
 */
class PasskeyNotRegisteredError extends Error {
  constructor(message) {
    message = message || "The passkey may be saved in passbolt, but the website could not register it.";
    super(message);
    this.name = "PasskeyNotRegisteredError";
  }
}

export default PasskeyNotRegisteredError;
