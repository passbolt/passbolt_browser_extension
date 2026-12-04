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
 */
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import Keyring from "../keyring";
import DecryptPrivateKeyService from "../../service/crypto/decryptPrivateKeyService";
import EncryptPrivateKeyService from "../../service/crypto/encryptPrivateKeyService";

class AccountModel {
  /**
   * Constructor
   * @public
   */
  constructor() {
    this.keyring = new Keyring();
  }

  /**
   * Decrypt and encrypt the private key with new passphrase of an account to the browser extension.
   * @param {string} oldPassphrase The old passphrase
   * @param {string} newPassphrase The new passphrase
   * @returns {Promise<string>}
   * @throws {Error} if something went wrong while updating the private passphrase
   */
  async rotatePrivateKeyPassphrase(oldPassphrase, newPassphrase) {
    const privateArmoredKey = this.keyring.findPrivate().armoredKey;
    const encryptedPrivateKey = await OpenpgpAssertion.readKeyOrFail(privateArmoredKey);
    const decryptedPrivateKey = await DecryptPrivateKeyService.decrypt(encryptedPrivateKey, oldPassphrase);
    const reEncryptedPrivateKey = await EncryptPrivateKeyService.encrypt(decryptedPrivateKey, newPassphrase);
    return reEncryptedPrivateKey.armor();
  }

  /**
   * Update the currently stored private key with the given private key into the local storage.
   * @param {string} newPrivateArmoredKey armored private key
   * @returns {Promise<void>}
   * @throws {Error} if the new private key doesn't match the one already registered locally
   */
  async updatePrivateKey(newPrivateArmoredKey) {
    const currentPrivateKey = this.keyring.findPrivate();
    const newPrivateKey = await OpenpgpAssertion.readKeyOrFail(newPrivateArmoredKey);
    if (currentPrivateKey.fingerprint.toUpperCase() !== newPrivateKey.getFingerprint().toUpperCase()) {
      throw new Error("The private key to import doesn't match the current private key.");
    }
    await this.keyring.importPrivate(newPrivateArmoredKey);
  }
}

export default AccountModel;
