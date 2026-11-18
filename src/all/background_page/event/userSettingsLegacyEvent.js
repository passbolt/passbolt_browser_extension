/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         5.19.0
 */

import GetLegacyUserSettingsController from "../controller/account/getLegacyUserSettingsController";

/**
 * Listens to the legacy user settings events
 * @param {Worker} worker
 */
const listen = function (worker) {
  /**
   * Get the user settings of the active account in the legacy config format.
   * @listens passbolt.user-settings.get-legacy-user-settings
   * @param requestId {uuid} teh request identifier.
   */
  worker.port.on("passbolt.user-settings.get-legacy-user-settings", async (requestId) => {
    const controller = new GetLegacyUserSettingsController(worker, requestId);
    await controller._exec();
  });
};

export const UserSettingsLegacyEvents = { listen };
