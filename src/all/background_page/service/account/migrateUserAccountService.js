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
import { assertType } from "../../utils/assertions";
import AccountEntity from "../../model/entity/account/accountEntity";
import { Config } from "../../model/config";

class MigrateUserAccountService {
  /**
   * Migrate a user account from passbolt data to an account type "Account" in the local storage
   * @param {AccountEntity} account The account
   * @returns {Promise<void>}
   */
  static async migrate(account) {
    assertType(account, AccountEntity);
    await AccountLocalStorage.addActiveAccount(account);
    // Flush the user passbolt_data
    Config.flushUser();
  }
}

export default MigrateUserAccountService;
