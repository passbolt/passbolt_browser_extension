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
import PassboltResponseEntity from "passbolt-styleguide/src/shared/models/entity/apiService/PassboltResponseEntity";
import AbstractService from "passbolt-styleguide/src/shared/services/api/abstract/abstractService";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import { assertType } from "../../../utils/assertions";

const PASSKEY_VERIFICATION_RESOURCE_NAME = "account/settings/passkey-verification";

export default class PasskeyVerificationPreferenceApiService extends AbstractService {
  /**
   * Constructor
   * @param {ApiClientOptions} apiClientOptions
   */
  constructor(apiClientOptions) {
    super(apiClientOptions, PasskeyVerificationPreferenceApiService.RESOURCE_NAME);
  }

  /**
   * API passkey verification resource name
   * @returns {string}
   */
  static get RESOURCE_NAME() {
    return PASSKEY_VERIFICATION_RESOURCE_NAME;
  }

  /**
   * Find the current user's passkey verification preference.
   * @returns {Promise<PassboltResponseEntity>} The account setting, or a null body while the user has not chosen.
   */
  async find() {
    const url = this.apiClient.buildUrl(this.apiClient.baseUrl.toString());
    const response = await this.apiClient.fetchAndHandleResponse("GET", url);
    return new PassboltResponseEntity(response);
  }

  /**
   * Save the current user's passkey verification preference.
   * @param {PasskeyVerificationPreferenceEntity} preference The preference.
   * @returns {Promise<PassboltResponseEntity>} The saved account setting.
   */
  async update(preference) {
    assertType(preference, PasskeyVerificationPreferenceEntity);
    const bodyString = this.apiClient.buildBody(preference.toDto());
    const url = this.apiClient.buildUrl(this.apiClient.baseUrl.toString());
    const response = await this.apiClient.fetchAndHandleResponse("POST", url, bodyString);
    return new PassboltResponseEntity(response);
  }
}
