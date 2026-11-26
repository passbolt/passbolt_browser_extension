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
import ExternalResourceEntity from "../../model/entity/resource/external/externalResourceEntity";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";
import PasswordDraftsService from "../../service/passwordDraft/passwordDraftsService";

class GetPasswordDraftForSaveController {
  /**
   * GetPasswordDraftForSaveController constructor
   * @param {Worker} worker
   * @param {string} requestId uuid
   * @param {AccountEntity} account The user account
   */
  constructor(worker, requestId, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.getPassphraseService = new GetPassphraseService(account);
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
   * Get a password draft decrypted, as a resource to save.
   * The passphrase is requested if it is not remembered.
   * @param {string} passwordDraftId The password draft identifier.
   * @returns {Promise<object>} The resource to save dto.
   * @throws {Error} If the password draft does not exist.
   */
  async exec(passwordDraftId) {
    const passphrase = await this.getPassphraseService.getPassphrase(this.worker);
    const passwordDraft = await this.passwordDraftsService.getForSave(passwordDraftId, passphrase);
    if (!passwordDraft) {
      throw new Error("No unsaved password found.");
    }

    const resource = new ExternalResourceEntity({
      name: passwordDraft.name,
      uris: [passwordDraft.uri],
      username: passwordDraft.username,
      secret_clear: passwordDraft.password,
    });
    return resource.toDto();
  }
}

export default GetPasswordDraftForSaveController;
