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
 * @since         4.8.2
 */
import storage from "../../sdk/storage";
import { Config } from "../../model/config";
import GetLegacyAccountService from "./getLegacyAccountService";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import AccountEntity from "../../model/entity/account/accountEntity";

const ACTIVE_ACCOUNT_KEY = "active-account";

class GetActiveAccountService {
  /**
   * Get the active account associated with this extension.
   * @return {Promise<AccountEntity>}
   * @throw {Error} if no account yet associated with this extension.
   * @throw {Error} if the stored account cannot be verified (AccountLocalStorage::getAndVerifyActiveAccount).
   * It is not caught: falling back to the legacy passbolt data for now.
   */
  get() {
    return navigator.locks.request(ACTIVE_ACCOUNT_KEY, async () => {
      const account = await AccountLocalStorage.getAndVerifyActiveAccount();
      if (account != null) {
        try {
          return new AccountEntity(account, { validateUsername: false });
        } catch (error) {
          // Log error and fallback to the passbolt data
          console.error(error);
        }
      }
      // Check if the storage have some data
      if (Object.keys(storage._data).length === 0) {
        // Fix the initialization of the storage after an update
        await storage.init();
        // Initialization of the config to get the user information
        Config.init();
      }
      // @deprecated legacy account will be removed
      return GetLegacyAccountService.get();
    });
  }
}

export default new GetActiveAccountService();
