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

import AccountLocalStorage from "../local_storage/accountLocalStorage";
import AccountEntity from "../../model/entity/account/accountEntity";

class UpdateAccountService {
  /**
   * Update the server public key of the active account
   * @param {string} serverPublicArmoredKey The server public armored key
   * @returns {Promise<void>}
   */
  async updateServerPublicKey(serverPublicArmoredKey) {
    await this.updateActiveAccount((accountEntity) => {
      accountEntity.serverPublicArmoredKey = serverPublicArmoredKey;
    });
  }

  /**
   * Get the active account, apply the update and store it.
   * @param {function(AccountEntity)} update The function updating the account entity
   * @returns {Promise<void>}
   * @private
   */
  async updateActiveAccount(update) {
    // updateServer public key calls this method:
    // 1. schema and write errors reach ReplaceServerKeyController -> emits ERROR -> UI shows UNEXPECTED_ERROR
    // 2. No account stored -> logged silently (legacy fallback)
    const accountDto = await AccountLocalStorage.getActiveAccount();
    if (!accountDto) {
      console.error(new Error("No active account is stored"));
      return;
    }
    const accountEntity = new AccountEntity(accountDto, { validateUsername: false });
    update(accountEntity);
    await AccountLocalStorage.updateActiveAccount(accountEntity);
  }
}

export default UpdateAccountService;
