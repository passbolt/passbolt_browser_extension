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
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import VerifyMessageService from "../crypto/verifyMessageSign";
import AccountLocalStorage from "./accountLocalStorage";

/**
 * A placeholder signature, for the tests storing an account without checking its signature.
 * @returns {string}
 */
export const defaultAccountSignature = () => "account-signature";

/**
 * Store an account as the active account with a placeholder signature, bypassing the signature computation.
 * For the tests that need an active account as a precondition and do not check its signature.
 * @param {AccountEntity} account The account
 * @param {string} [signature] The signature to store next to it, a placeholder by default
 * @returns {Promise<void>}
 */
export const storeActiveAccount = async (account, signature = defaultAccountSignature()) => {
  const accountDto = { ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN), signature };
  await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: [accountDto] });
  AccountLocalStorage.flushCache();
};

/**
 * Verify the signature of an account entry as the account local storage stores it: the dto read from the storage,
 * without its signature, verified as is (not rebuilt through an entity) with the given public key.
 * @param {object} storedAccountDto The account entry read from the storage
 * @param {string} [armoredPublicKey] The public key, the account public key by default
 * @returns {Promise<boolean>}
 */
export const verifyStoredAccountSignature = async (
  storedAccountDto,
  armoredPublicKey = storedAccountDto.user_public_armored_key,
) => {
  const { signature: armoredSignature, ...accountDto } = storedAccountDto;
  const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(accountDto));
  const signature = await OpenpgpAssertion.readSignatureOrFail(armoredSignature);
  const verificationKey = await OpenpgpAssertion.readKeyOrFail(armoredPublicKey);
  try {
    await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, [verificationKey]);
    return true;
  } catch {
    return false;
  }
};
