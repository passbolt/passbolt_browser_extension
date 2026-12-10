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
 * @since         5.18.0
 */
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import GetDecryptedUserPrivateKeyService from "../account/getDecryptedUserPrivateKeyService";
import DecryptMessageService from "../crypto/decryptMessageService";
import FindSecretService from "../secret/findSecretService";

/**
 * Finds and decrypts the secret of a passkey. The other secret decryption paths refuse a passkey secret, so its key
 * material is decrypted only here, for signing in the background.
 */
class DecryptPasskeySecretService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.findSecretService = new FindSecretService(account, apiClientOptions);
  }

  /**
   * Find and decrypt the secret of a passkey resource.
   * @param {string} resourceId The passkey resource id.
   * @param {string} passphrase The user passphrase.
   * @returns {Promise<SecretDataV5PasskeyEntity>}
   * @throws {PasskeyCredentialUnavailableError} If the secret is not a valid passkey secret.
   */
  async findAndDecrypt(resourceId, passphrase) {
    const secret = await this.findSecretService.findByResourceId(resourceId);
    const privateKey = await GetDecryptedUserPrivateKeyService.getKey(passphrase);
    const secretMessage = await OpenpgpAssertion.readMessageOrFail(secret.data);
    const decryptedSecretMessage = await DecryptMessageService.decrypt(secretMessage, privateKey);
    return DecryptPasskeySecretService.parse(decryptedSecretMessage);
  }

  /**
   * Parse a decrypted passkey secret. The entity requires the passkey marker, so a secret of another type is refused.
   * @param {string} decryptedSecretMessage The decrypted secret.
   * @returns {SecretDataV5PasskeyEntity}
   * @throws {PasskeyCredentialUnavailableError} If the secret is not a valid passkey secret.
   * @private
   */
  static parse(decryptedSecretMessage) {
    let secretDto;
    try {
      secretDto = JSON.parse(decryptedSecretMessage);
    } catch {
      throw new PasskeyCredentialUnavailableError("The passkey secret cannot be parsed.");
    }
    try {
      return new SecretDataV5PasskeyEntity(secretDto);
    } catch (error) {
      if (error instanceof EntityValidationError) {
        throw new PasskeyCredentialUnavailableError("The passkey secret is not valid.");
      }
      throw error;
    }
  }
}

export default DecryptPasskeySecretService;
