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
 * @since         3.6.0
 */

import SetupModel from "../../model/setup/setupModel";
import AccountRecoverEntity from "../../model/entity/account/accountRecoverEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import FindAccountTemporaryService from "../../service/account/findAccountTemporaryService";
import ToolbarService from "../../service/toolbar/toolbarService";
import AddAccountService from "../../service/account/addAccountService";
import FlushAllOfflineOPFSStoreService from "../../service/offline/flushAllOfflineOPFSStoreService";

class CompleteRecoverController {
  /**
   * Constructor.
   * @param {Worker} worker The associated worker.
   * @param {string} requestId The associated request id.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(worker, requestId, apiClientOptions) {
    this.worker = worker;
    this.requestId = requestId;
    this.addAccountService = new AddAccountService();
    this.setupModel = new SetupModel(apiClientOptions);
  }

  /**
   * Controller executor.
   * @returns {Promise<void>}
   */
  async _exec() {
    try {
      await this.exec();
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Complete the recover:
   * - Complete the recover.
   * - Flush the offline OPFS storages of any previously installed account.
   * - Set the extension account in the local storage.
   * @returns {Promise<void>}
   */
  async exec() {
    const temporaryAccount = await FindAccountTemporaryService.exec(this.worker.port._port.name);
    const accountRecovered = new AccountEntity(
      temporaryAccount.account.toDto(AccountRecoverEntity.ALL_CONTAIN_OPTIONS),
    );
    await this.setupModel.completeRecover(temporaryAccount.account);
    // Remove the offline data any previously installed account left on the browser profile.
    await FlushAllOfflineOPFSStoreService.exec();
    await this.addAccountService.addAccountAndImportKeyring(accountRecovered, temporaryAccount.passphrase);

    // For Edge to avoid a double click on the QA icon when the account is set
    ToolbarService.setQuickaccessPopup();
  }
}

export default CompleteRecoverController;
