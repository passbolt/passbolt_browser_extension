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
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import RequestInQuickAccessService from "./requestInQuickAccessService";

/**
 * Asks the user for their passkey verification preference.
 */
class RequestPasskeyVerificationPreferenceService {
  /**
   * Ask the user for their preference: QuickAccess shows the choice screen itself, the in-form menu opens QuickAccess
   * for it.
   * @param {Worker} worker The worker of the user's choice: QuickAccess or the in-form menu.
   * @param {string} rpId The relying party id the choice screen names.
   * @returns {Promise<string>} The preference the user chose.
   * @throws {UserAbortsOperationError} If the user closes the choice screen.
   */
  static async request(worker, rpId) {
    if (worker.name === InformMenuPagemod.appName) {
      return RequestInQuickAccessService.request("passkey-verification-preference", [
        { name: "passkeyRpId", value: rpId },
      ]);
    }

    return worker.port.request("passbolt.passkey.request-verification-preference", { rpId });
  }
}

export default RequestPasskeyVerificationPreferenceService;
