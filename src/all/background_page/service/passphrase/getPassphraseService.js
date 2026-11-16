/**
 * Passphrase controller.
 *
 * @copyright (c) 2019 Passbolt SA
 * @licence GNU Affero General Public License http://www.gnu.org/licenses/agpl-3.0.en.html
 */

import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import Keyring from "../../model/keyring";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import RequestInQuickAccessService from "../ui/requestInQuickAccessService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import UserRememberMeLatestChoiceLocalStorage from "../local_storage/userRememberMeLatestChoiceLocalStorage";
import UserRememberMeLatestChoiceEntity from "../../model/entity/rememberMe/userRememberMeLatestChoiceEntity";
import { assertPassphrase } from "../../utils/assertions";
import KeepSessionAliveService from "../session_storage/keepSessionAliveService";

export default class GetPassphraseService {
  constructor(account) {
    this.userRememberMeLatestChoiceStorage = new UserRememberMeLatestChoiceLocalStorage(account);
  }

  /**
   * Get the user master password.
   *
   * @param {Worker} worker The worker from which the request comes from.
   * @return {Promise<string>}
   * @throw Error if the passphrase is not valid.
   */
  async getPassphrase(worker) {
    const passphrase = await PassphraseStorageService.get();
    if (passphrase) {
      return passphrase;
    }
    return this.requestPassphrase(worker);
  }

  /**
   * Read the user master password from the storage.
   * @return {Promise<string>}
   * @throw Error if the passphrase is not available.
   */
  async getFromStorageOrFail() {
    const passphrase = await PassphraseStorageService.get();
    if (!passphrase) {
      throw new Error("No passphrase found in the session storage.");
    }
    return passphrase;
  }

  /**
   * Request the user passphrase.
   *
   * @param {Worker} worker The worker from which the request comes from.
   * @param {object} [options] The prompt options.
   * @param {{rpId: string, purpose: string, ceremony: string}} [options.passkeyPrompt] The passkey variant of the prompt.
   * @throw Error if the passphrase is not valid.
   * @return {Promise<string>}
   */
  async requestPassphrase(worker, options = {}) {
    const requestResult = await worker.port.request("passbolt.passphrase.request", options.passkeyPrompt);
    const { passphrase, rememberMe } = requestResult;
    await this.validatePassphrase(passphrase);
    await this.rememberPassphrase(passphrase, rememberMe);

    return passphrase;
  }

  /**
   * Get the user passphrase from the storage, or request it from the Quick Access in detached mode.
   * @returns {Promise<string>}
   */
  async requestPassphraseFromQuickAccess() {
    const storedPassphrase = await PassphraseStorageService.get();
    if (storedPassphrase) {
      return storedPassphrase;
    }
    return this.promptPassphraseInQuickAccess();
  }

  /**
   * Prompt the user passphrase in the Quick Access, even when it is remembered.
   * @param {object} [options] The prompt options.
   * @param {{rpId: string, purpose: string, ceremony: string}} [options.passkeyPrompt] The passkey variant of the prompt.
   * @returns {Promise<string>}
   * @throws {UserAbortsOperationError} If the user closes the Quick Access.
   */
  async promptPassphraseInQuickAccess(options = {}) {
    const { passkeyPrompt } = options;
    const parameters = passkeyPrompt
      ? [
          { name: "passkeyRpId", value: passkeyPrompt.rpId },
          { name: "passkeyPurpose", value: passkeyPrompt.purpose },
          { name: "passkeyCeremony", value: passkeyPrompt.ceremony },
        ]
      : [];
    const { passphrase, rememberMe } = await RequestInQuickAccessService.request("request-passphrase", parameters);
    await this.validatePassphrase(passphrase);
    await this.rememberPassphrase(passphrase, rememberMe);

    return passphrase;
  }

  /**
   * Remember the user passphrase for a given duration.
   * @param {string} passphrase The passphrase.
   * @param {integer|string} duration The duration in second to remember the passphrase for.
   *  If -1 given then it will remember the passphrase until the user is logged out.
   * @private
   */
  async rememberPassphrase(passphrase, duration) {
    if (!duration || !Number.isInteger(duration)) {
      return;
    }

    await Promise.all([PassphraseStorageService.set(passphrase, duration), KeepSessionAliveService.start()]);
    const userRememberMeLatestChoiceEntity = new UserRememberMeLatestChoiceEntity({
      duration: parseInt(duration, 10),
    });
    this.userRememberMeLatestChoiceStorage.set(userRememberMeLatestChoiceEntity);
  }

  /**
   * Validate the passphrase.
   * @param {string} passphrase The passphrase.
   * @returns {Promise<void>}
   * @throws {Error} Error if the passphrase is not a valid utf-8 string.
   * @throws {InvalidMasterPasswordError} if the passphrase is not valid.
   */
  async validatePassphrase(passphrase) {
    assertPassphrase(passphrase);

    const keyring = new Keyring();
    const userPrivateArmoredKey = keyring.findPrivate().armoredKey;
    const userPrivateKey = await OpenpgpAssertion.readKeyOrFail(userPrivateArmoredKey);
    await DecryptPrivateKeyService.decrypt(userPrivateKey, passphrase);
  }
}
