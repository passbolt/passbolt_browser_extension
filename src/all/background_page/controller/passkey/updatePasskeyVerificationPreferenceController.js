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
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import UpdatePasskeyVerificationPreferenceService from "../../service/passkey/updatePasskeyVerificationPreferenceService";

class UpdatePasskeyVerificationPreferenceController {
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
    this.updatePasskeyVerificationPreferenceService = new UpdatePasskeyVerificationPreferenceService(
      account,
      apiClientOptions,
    );
  }

  /**
   * Controller executor.
   * @param {object} preferenceDto The preference dto.
   * @returns {Promise<void>}
   */
  async _exec(preferenceDto) {
    try {
      const result = await this.exec(preferenceDto);
      this.worker.port.emit(this.requestId, "SUCCESS", result);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Update the user's passkey verification preference.
   * @param {object} preferenceDto The preference dto.
   * @returns {Promise<PasskeyVerificationPreferenceEntity>} The saved preference.
   */
  async exec(preferenceDto) {
    const preference = new PasskeyVerificationPreferenceEntity(preferenceDto);
    return this.updatePasskeyVerificationPreferenceService.update(preference);
  }
}

export default UpdatePasskeyVerificationPreferenceController;
