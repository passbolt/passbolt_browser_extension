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
 * @since         5.19.0
 */
import PasswordDraftsService from "../../service/passwordDraft/passwordDraftsService";

class RemovePasswordDraftController {
  /**
   * RemovePasswordDraftController constructor
   * @param {Worker} worker
   * @param {string} requestId uuid
   * @param {AccountEntity} account The user account
   */
  constructor(worker, requestId, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.passwordDraftsService = new PasswordDraftsService(account);
  }

  /**
   * Controller executor.
   * @returns {Promise<void>}
   */
  async _exec() {
    try {
      const result = await this.exec.apply(this, arguments);
      this.worker.port.emit(this.requestId, "SUCCESS", result);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Remove a password draft, once saved or dismissed by the user.
   * @param {string} passwordDraftId The password draft identifier.
   * @returns {Promise<void>}
   */
  async exec(passwordDraftId) {
    await this.passwordDraftsService.remove(passwordDraftId);
  }
}

export default RemovePasswordDraftController;
