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
import AuthVerifyServerKeyService from "../api/auth/authVerifyServerKeyService";
import UpdateAccountService from "../account/updateAccountService";
import Keyring from "../../model/keyring";

class ReplaceServerKeyService {
  /**
   * @constructor
   * @param {ApiClientOptions} apiClientOptions The api client options
   */
  constructor(apiClientOptions) {
    this.authVerifyServerKeyService = new AuthVerifyServerKeyService(apiClientOptions);
    this.updateAccountService = new UpdateAccountService();
  }

  /**
   * Replace the server key with the one the server serves, after the user accepted it on the login page.
   * Called by the sign-in once the passphrase is known, so the account update can be signed.
   *
   * @param {AccountEntity} account The signing-in account, its server key is updated in memory too
   * @param {string} passphrase The user passphrase
   * @returns {Promise<void>}
   */
  async exec(account, passphrase) {
    const serverKeyDto = await this.authVerifyServerKeyService.getServerKey();
    // Throws if the key is not a public key
    await new Keyring().importServerPublicKey(serverKeyDto.armored_key, account.domain);
    // Update the accounts LS
    await this.updateAccountService.updateServerPublicKey(serverKeyDto.armored_key, passphrase);
    // Keep the in-memory account in line for the rest of the sign-in (i.e. the _passbolt_data migration).
    account.serverPublicArmoredKey = serverKeyDto.armored_key;
  }
}

export default ReplaceServerKeyService;
