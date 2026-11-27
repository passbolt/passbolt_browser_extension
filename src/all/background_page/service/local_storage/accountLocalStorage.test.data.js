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
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import SignMessageService from "../crypto/signMessageService";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";

/**
 * A placeholder signature, for the tests storing an account without checking its signature.
 * @returns {string}
 */
export const defaultAccountSignature = () => "account-signature";

/**
 * Store an account as the active account, signed with its own private key, bypassing the account local storage.
 * For the tests that need a stored active account as a precondition: it is stored as the account local storage would
 * store it, so it verifies.
 * @param {AccountEntity} account The account
 * @param {string} [passphrase] The passphrase of the account private key, ada's by default
 * @returns {Promise<object>} The stored account dto, with its signature
 */
export const storeActiveAccount = async (account, passphrase = pgpKeys.ada.passphrase) => {
  const accountDto = await signAccountDto(
    account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
    account.userPrivateArmoredKey,
    passphrase,
  );
  await writeStoredAccounts([accountDto]);
  return accountDto;
};

/**
 * Sign an account dto with any private key, the way the account local storage signs it, and return it as stored.
 * For the tests building an account signed with a key other than its own.
 * @param {object} accountDto The account dto, without signature
 * @param {string} armoredPrivateKey The private key to sign with
 * @param {string} passphrase The passphrase of the private key
 * @returns {Promise<object>} The account dto with its signature
 */
export const signAccountDto = async (accountDto, armoredPrivateKey, passphrase) => {
  const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(armoredPrivateKey, passphrase);
  const message = await OpenpgpAssertion.createMessageOrFail(JSON.stringify(accountDto));
  const signature = await SignMessageService.signMessage(message, [privateKey], true);
  return { ...accountDto, signature };
};

/**
 * Write accounts dtos directly in the browser storage, bypassing the account local storage, and flush its cache.
 * @param {Array<object>} accountDtos The accounts dtos as they should be stored
 * @returns {Promise<void>}
 */
export const writeStoredAccounts = async (accountDtos) => {
  await browser.storage.local.set({ [AccountLocalStorage.ACCOUNTS_LOCAL_STORAGE_KEY]: accountDtos });
  AccountLocalStorage.flushCache();
};

/**
 * Verify the signature of an account entry as the account local storage stores it: the dto read from the storage,
 * without its signature, verified as is (not rebuilt through an entity) with the given public key, the account public
 * key by default.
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
