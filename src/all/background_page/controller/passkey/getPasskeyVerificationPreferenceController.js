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
import GetOrFindPasskeyVerificationPreferenceService from "../../service/passkey/getOrFindPasskeyVerificationPreferenceService";

class GetPasskeyVerificationPreferenceController {
  /**
   * @constructor
   * @param {Worker} worker
   * @param {string} requestId
   * @param {ApiClientOptions} apiClientOptions the api client options
   * @param {AccountEntity} account the user account
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.getOrFindPasskeyVerificationPreferenceService = new GetOrFindPasskeyVerificationPreferenceService(
      account,
      apiClientOptions,
    );
  }

  /**
   * Controller executor.
   * @returns {Promise<void>}
   */
  async _exec() {
    try {
      const result = await this.exec();
      this.worker.port.emit(this.requestId, "SUCCESS", result);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Get the user's passkey verification preference.
   * @returns {Promise<PasskeyVerificationPreferenceEntity|null>} null when the user has not chosen yet.
   */
  async exec() {
    return this.getOrFindPasskeyVerificationPreferenceService.getOrFind();
  }
}

export default GetPasskeyVerificationPreferenceController;
