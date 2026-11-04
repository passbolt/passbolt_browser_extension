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
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetPassphraseService from "../passphrase/getPassphraseService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";

/**
 * Gets the passphrase a passkey ceremony needs, and whether the user verified themselves in this ceremony.
 */
class PasskeyUserVerificationService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   */
  constructor(account) {
    this.getPassphraseService = new GetPassphraseService(account);
  }

  /**
   * Get the passphrase. The user is verified only when they enter it in this ceremony: a site requiring verification
   * always gets the prompt, and a site discouraging it is never told the user verified.
   * @param {Worker} worker The worker of the user's choice: QuickAccess or the in-form menu.
   * @param {string} userVerification "required", "preferred" or "discouraged".
   * @returns {Promise<{passphrase: string, userVerified: boolean}>}
   * @throws {UserAbortsOperationError} If the user closes the passphrase prompt.
   */
  async getPassphrase(worker, userVerification) {
    const storedPassphrase = userVerification === "required" ? null : await PassphraseStorageService.get();
    if (storedPassphrase) {
      return { passphrase: storedPassphrase, userVerified: false };
    }
    const passphrase = await this.promptPassphrase(worker);
    return { passphrase, userVerified: userVerification !== "discouraged" };
  }

  /**
   * Prompt for the passphrase: QuickAccess shows the prompt itself, the in-form menu opens QuickAccess for it.
   * @param {Worker} worker The worker of the user's choice.
   * @returns {Promise<string>}
   * @private
   */
  promptPassphrase(worker) {
    return worker.name === InformMenuPagemod.appName
      ? this.getPassphraseService.promptPassphraseInQuickAccess()
      : this.getPassphraseService.requestPassphrase(worker);
  }
}

export default PasskeyUserVerificationService;
