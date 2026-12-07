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

class GetPasswordDraftsController {
  /**
   * GetPasswordDraftsController constructor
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
   * Get all the password drafts, the most recent first.
   * Only the information to list them is returned, never the password.
   * @returns {Promise<Array<{id: string, name: string, uri: string, username: string}>>}
   */
  async exec() {
    const passwordDrafts = await this.passwordDraftsService.findAll();
    return passwordDrafts.map((passwordDraft) => ({
      id: passwordDraft.id,
      name: passwordDraft.name,
      uri: passwordDraft.uri,
      username: passwordDraft.username,
    }));
  }
}

export default GetPasswordDraftsController;
