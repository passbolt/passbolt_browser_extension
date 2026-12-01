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
import PasskeyVerificationPreferenceApiService from "../api/accountSettings/passkeyVerificationPreferenceApiService";

/**
 * Finds the user's passkey verification preference with the API.
 */
class FindPasskeyVerificationPreferenceService {
  /**
   * @constructor
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(apiClientOptions) {
    this.passkeyVerificationPreferenceApiService = new PasskeyVerificationPreferenceApiService(apiClientOptions);
  }

  /**
   * Find the preference.
   * @returns {Promise<PasskeyVerificationPreferenceEntity|null>} null when the user has not chosen yet.
   */
  async find() {
    const response = await this.passkeyVerificationPreferenceApiService.find();
    return response.body ? new PasskeyVerificationPreferenceEntity({ value: response.body.value }) : null;
  }
}

export default FindPasskeyVerificationPreferenceService;
