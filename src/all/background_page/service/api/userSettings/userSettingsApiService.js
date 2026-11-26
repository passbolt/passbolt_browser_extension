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
 * @since         v5.19.0
 */

import AbstractService from "../abstract/abstractService";
import PassboltResponseEntity from "passbolt-styleguide/src/shared/models/entity/apiService/PassboltResponseEntity";

const USER_SETTINGS_RESOURCE_NAME = "account/settings";

export default class UserSettingsApiService extends AbstractService {
  /**
   * Constructor
   * @param {ApiClientOptions} apiClientOptions
   */
  constructor(apiClientOptions) {
    super(apiClientOptions, UserSettingsApiService.RESOURCE_NAME);
  }

  /**
   * API user settings resource name
   * @returns {string}
   */
  static get RESOURCE_NAME() {
    return USER_SETTINGS_RESOURCE_NAME;
  }

  /**
   * Find all user settings.
   * @returns {Promise<PassboltResponseEntity>} the user settings dtos
   *
   */
  async findAll() {
    const response = await this.apiClient.findAll();
    return new PassboltResponseEntity(response);
  }
}
