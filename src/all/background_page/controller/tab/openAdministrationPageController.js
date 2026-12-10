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
 * @since         5.10.0
 */

import OpenAdministrationApiPageService from "../../service/ui/openAdministrationApiPageService";

export default class OpenAdministrationPageController {
  /**
   * @constructor
   * @param {Worker} worker The associated worker.
   * @param {string} requestId The associated request id.
   * @param {AccountEntity} account The account.
   */
  constructor(worker, requestId, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.openAdministrationApiPageService = new OpenAdministrationApiPageService(account);
  }

  /**
   * Wrapper of exec function to run it with worker.
   * @return {Promise<void>}
   */
  async _exec() {
    try {
      await this.exec.apply(this, arguments);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Opens an administration page in the current tab
   * @param {string} pageName The name of the administration page to open
   * @returns {Promise<void>}
   */
  async exec(pageName) {
    await this.openAdministrationApiPageService.openPage(pageName);
  }
}
