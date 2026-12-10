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
   * Update the server public key of the active account.
   * Errors are thrown, so a sign-in accepting a new server key fails rather than continuing with the old key stored.
   * No active account stored (legacy account not migrated yet) is logged, not thrown.
   * @param {string} serverPublicArmoredKey The server public armored key
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   */
  async updateServerPublicKey(serverPublicArmoredKey, passphrase) {
    // updateServer public key calls this method:
    // 1. schema and write errors reach ReplaceServerKeyController -> emits ERROR -> UI shows UNEXPECTED_ERROR
    // 2. No account stored -> logged silently (legacy fallback)
    await this.updateActiveAccount((accountEntity) => {
      accountEntity.serverPublicArmoredKey = serverPublicArmoredKey;
    }, passphrase);
  }

  /**
   * Update the first name and last name of the active account.
   * @param {string} firstName The user first name
   * @param {string} lastName The user last name
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   */
  async updateNames(firstName, lastName, passphrase) {
    try {
      await this.updateActiveAccount((accountEntity) => {
        accountEntity.firstName = firstName;
        accountEntity.lastName = lastName;
      }, passphrase);
    } catch (error) {
      // Log silently and continue
      console.error(error);
    }
  }

  /**
   * Update the security token of the active account.
   * Errors are logged, never thrown.
   * @param {SecurityTokenEntity} securityToken The security token
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   */
  async updateSecurityToken(securityToken, passphrase) {
    try {
      await this.updateActiveAccount((accountEntity) => {
        accountEntity.securityToken = securityToken;
      }, passphrase);
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Update the private key of the active account after passphrase changed.
   * @param {string} userPrivateArmoredKey The user private key
   * @param {string} passphrase The new passphrase
   * @returns {Promise<void>}
   */
  async updatePrivateKey(userPrivateArmoredKey, passphrase) {
    await this.updateActiveAccount((accountEntity) => {
      accountEntity.userPrivateArmoredKey = userPrivateArmoredKey;
    }, passphrase);
  }

  /**
   * Get the active account, apply the update and store it signed.
   * @param {function(AccountEntity)} update The function updating the account entity
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   * @private
   */
  async updateActiveAccount(update, passphrase) {
    const accountDto = await AccountLocalStorage.getAndVerifyActiveAccount();
    if (!accountDto) {
      console.error(new Error("No active account is stored"));
      return;
    }
    const accountEntity = new AccountEntity(accountDto, { validateUsername: false });
    update(accountEntity);
    await AccountLocalStorage.updateActiveAccount(accountEntity, passphrase);
  }
}

export default UpdateAccountService;
