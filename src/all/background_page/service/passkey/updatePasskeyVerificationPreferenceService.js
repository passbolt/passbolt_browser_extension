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
import PasskeyVerificationPreferenceLocalStorage from "../local_storage/passkeyVerificationPreferenceLocalStorage";
import { assertType } from "../../utils/assertions";

/**
 * Saves the user's passkey verification preference in the account settings, then in the local storage.
 */
class UpdatePasskeyVerificationPreferenceService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.passkeyVerificationPreferenceApiService = new PasskeyVerificationPreferenceApiService(apiClientOptions);
    this.passkeyVerificationPreferenceLocalStorage = new PasskeyVerificationPreferenceLocalStorage(account);
  }

  /**
   * Update the preference.
   * @param {PasskeyVerificationPreferenceEntity} preference The preference.
   * @returns {Promise<PasskeyVerificationPreferenceEntity>} The saved preference.
   */
  async update(preference) {
    assertType(preference, PasskeyVerificationPreferenceEntity);
    const response = await this.passkeyVerificationPreferenceApiService.update(preference);
    const savedPreference = new PasskeyVerificationPreferenceEntity({ value: response.body.value });
    await this.passkeyVerificationPreferenceLocalStorage.setData(savedPreference);
    return savedPreference;
  }
}

export default UpdatePasskeyVerificationPreferenceService;
