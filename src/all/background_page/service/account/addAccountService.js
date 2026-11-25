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
import Keyring from "../../model/keyring";
import { assertType } from "../../utils/assertions";
import AccountEntity from "../../model/entity/account/accountEntity";
import { Config } from "../../model/config";

class AddAccountService {
  /**
   * Constructor
   */
  constructor() {
    this.keyring = new Keyring();
  }
  /**
   * Sign an accoutn type "Account", add it in the local storage and import the keyring
   * @param {AccountEntity} account The account
   * @param {string} passphrase The passphrase of the account private key
   * @returns {Promise<void>}
   */
  async addAccountAndImportKeyring(account, passphrase) {
    assertType(account, AccountEntity);
    await AccountLocalStorage.addActiveAccount(account, passphrase);
    // Import keyring
    this.keyring.flush(Keyring.PUBLIC);
    this.keyring.flush(Keyring.PRIVATE);
    await this.keyring.importServerPublicKey(account.serverPublicArmoredKey, account.domain);
    await this.keyring.importPublic(account.userPublicArmoredKey, account.userId);
    await this.keyring.importPrivate(account.userPrivateArmoredKey);
    // Flush the user passbolt_data
    Config.flushUser();
  }
}

export default AddAccountService;
