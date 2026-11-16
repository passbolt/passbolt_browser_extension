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
import PasskeyVerificationPreferenceLocalStorage from "../local_storage/passkeyVerificationPreferenceLocalStorage";
import FindAndUpdatePasskeyVerificationPreferenceLocalStorageService from "./findAndUpdatePasskeyVerificationPreferenceLocalStorageService";

/**
 * Gets the user's passkey verification preference from the local storage, or finds it with the API and
 * stores it.
 */
class GetOrFindPasskeyVerificationPreferenceService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.passkeyVerificationPreferenceLocalStorage = new PasskeyVerificationPreferenceLocalStorage(account);
    this.findAndUpdatePasskeyVerificationPreferenceLocalStorageService =
      new FindAndUpdatePasskeyVerificationPreferenceLocalStorageService(account, apiClientOptions);
  }

  /**
   * Get or find the preference.
   * @returns {Promise<PasskeyVerificationPreferenceEntity|null>} null when the user has not chosen yet.
   */
  async getOrFind() {
    const storedDto = await this.passkeyVerificationPreferenceLocalStorage.getData();
    if (storedDto) {
      return new PasskeyVerificationPreferenceEntity(storedDto);
    }

    return this.findAndUpdatePasskeyVerificationPreferenceLocalStorageService.findAndUpdate();
  }
}

export default GetOrFindPasskeyVerificationPreferenceService;
