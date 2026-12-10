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
 * @since         4.4.0
 */

import UserEntity from "../../model/entity/user/userEntity";
import UserModel from "../../model/user/userModel";
import UpdateAccountService from "../../service/account/updateAccountService";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";

class UpdateUserController {
  /**
   * Constructor
   * @param {Worker} worker
   * @param {string} requestId uuid
   * @param {ApiClientOptions} apiClientOptions The
   * @param {AccountEntity} account The account associated to the worker.
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.account = account;
    this.userModel = new UserModel(apiClientOptions, account);
    this.updateAccountService = new UpdateAccountService();
    this.getPassphraseService = new GetPassphraseService(account);
  }

  /**
   * Controller executor.
   * @returns {Promise<void>}
   */
  async _exec(userDto) {
    try {
      const updatedUser = await this.exec(userDto);
      this.worker.port.emit(this.requestId, "SUCCESS", updatedUser);
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Update the given user on the API.
   * @param {object} userDto the user dto to register on the API
   * @return {Promise<UserEntity>}
   */
  async exec(userDto) {
    const userEntity = new UserEntity(userDto);
    // An admin can update other users, only the signed-in user's names belong to the account
    if (userEntity.id === this.account.userId) {
      const passphrase = await this.getPassphraseService.getPassphrase(this.worker);
      const updatedUser = await this.userModel.update(userEntity, true);
      await this.updateAccountNames(updatedUser, passphrase);
      return updatedUser;
    } else {
      return await this.userModel.update(userEntity, true);
    }
  }

  /**
   * Update the names of the active account, signed with the user passphrase.
   * Errors are logged as the user is already updated on the API.
   * @param {UserEntity} user The updated user
   * @param {string} passphrase The passphrase
   * @returns {Promise<void>}
   * @private
   */
  async updateAccountNames(user, passphrase) {
    await this.updateAccountService.updateNames(user.profile.firstName, user.profile.lastName, passphrase);
  }
}

export default UpdateUserController;
