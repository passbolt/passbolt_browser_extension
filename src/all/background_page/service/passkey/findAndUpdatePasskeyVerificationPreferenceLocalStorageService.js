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
import FindPasskeyVerificationPreferenceService from "./findPasskeyVerificationPreferenceService";

const FIND_AND_UPDATE_PASSKEY_VERIFICATION_PREFERENCE_LS_LOCK_PREFIX =
  "FIND_AND_UPDATE_PASSKEY_VERIFICATION_PREFERENCE_LS_LOCK-";

/**
 * Find the passkey verification preference from the API and store it in the local storage.
 */
export default class FindAndUpdatePasskeyVerificationPreferenceLocalStorageService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.account = account;
    this.findPasskeyVerificationPreferenceService = new FindPasskeyVerificationPreferenceService(apiClientOptions);
    this.passkeyVerificationPreferenceLocalStorage = new PasskeyVerificationPreferenceLocalStorage(account);
  }

  /**
   * Find the preference and store it. Concurrent calls share one API call.
   * @returns {Promise<PasskeyVerificationPreferenceEntity|null>} null when the user has not chosen yet.
   */
  async findAndUpdate() {
    const lockKey = `${FIND_AND_UPDATE_PASSKEY_VERIFICATION_PREFERENCE_LS_LOCK_PREFIX}${this.account.id}`;

    return await navigator.locks.request(lockKey, { ifAvailable: true }, async (lock) => {
      // An update is already in progress: wait for it and return what it stored.
      if (!lock) {
        return await navigator.locks.request(lockKey, { mode: "shared" }, async () => {
          const preferenceDto = await this.passkeyVerificationPreferenceLocalStorage.getData();
          return preferenceDto ? new PasskeyVerificationPreferenceEntity(preferenceDto) : null;
        });
      }

      const preference = await this.findPasskeyVerificationPreferenceService.find();
      if (preference) {
        await this.passkeyVerificationPreferenceLocalStorage.setData(preference);
      }
      return preference;
    });
  }
}
