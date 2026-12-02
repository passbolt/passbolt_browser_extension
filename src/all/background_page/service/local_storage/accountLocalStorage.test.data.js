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
import CanonicalJsonUtils from "../../utils/format/canonicalJson";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import SignMessageService from "../crypto/signMessageService";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { generateAccountId } from "../../utils/accountId";
import { defaultLocalStorageMetadataDto } from "../../model/entity/localStorage/localStorageMetadataEntity.test.data";

/**
 * A placeholder signature, for the tests storing an account without checking its signature.
 * It has the format of an armored signature, as the account metadata requires, but does not verify anything.
 * @returns {string}
 */
export const defaultAccountSignature = () => defaultLocalStorageMetadataDto().signature;

/**
 * Get the account id of an account dto, the key of its metadata in the accounts metadata.
 * @param {object} accountDto The account dto
 * @returns {string}
 */
export const getAccountDtoId = (accountDto) => generateAccountId(accountDto.domain, accountDto.user_id);

/**
 * Read the metadata of an account dto directly from the browser storage.
 * @param {object} accountDto The account dto
 * @returns {Promise<object|undefined>}
 */
export const readStoredAccountMetadata = async (accountDto) => {
  const metadataKey = AccountLocalStorage.ACCOUNTS_METADATA_LOCAL_STORAGE_KEY;
  const { [metadataKey]: metadata } = await browser.storage.local.get([metadataKey]);
  return metadata?.[getAccountDtoId(accountDto)];
};

/**
 * Store an account as the active account, signed with its own private key, bypassing the account local storage.
 * For the tests that need a stored active account as a precondition: it is stored as the account local storage would
 * store it, so it verifies.
 * @param {AccountEntity} account The account
 * @param {string} [passphrase] The passphrase of the account private key, ada's by default
 * @returns {Promise<object>} The stored account dto
 */
export const storeActiveAccount = async (account, passphrase = pgpKeys.ada.passphrase) => {
  const accountDto = account.toDto(AccountLocalStorage.DEFAULT_CONTAIN);
  const signature = await signAccountDto(accountDto, account.userPrivateArmoredKey, passphrase);
  await writeStoredAccounts([accountDto]);
  await writeStoredAccountMetadata(accountDto, signature);
  return accountDto;
};

/**
 * Sign an account dto with any private key, the way the account local storage signs it: its canonical JSON.
 * For the tests building an account signed with a key other than its own.
 * @param {object} accountDto The account dto
 * @param {string} armoredPrivateKey The private key to sign with
 * @param {string} passphrase The passphrase of the private key
 * @returns {Promise<string>} The armored detached signature
 */
export const signAccountDto = async (accountDto, armoredPrivateKey, passphrase) => {
  const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(armoredPrivateKey, passphrase);
  const message = await OpenpgpAssertion.createMessageOrFail(CanonicalJsonUtils.stringify(accountDto));
  return SignMessageService.signMessage(message, [privateKey], true);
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
 * Write the metadata of an account directly in the browser storage, as the only entry of the accounts metadata,
 * bypassing the account local storage, and flush its cache.
 * @param {object} accountDto The account dto the metadata belongs to
 * @param {*} signature The signature to store, as is
 * @returns {Promise<void>}
 */
export const writeStoredAccountMetadata = async (accountDto, signature) => {
  const metadataDto = defaultLocalStorageMetadataDto({ last_updated: new Date().toISOString(), signature });
  await browser.storage.local.set({
    [AccountLocalStorage.ACCOUNTS_METADATA_LOCAL_STORAGE_KEY]: { [getAccountDtoId(accountDto)]: metadataDto },
  });
  AccountLocalStorage.flushCache();
};

/**
 * Verify the signature of an account as the account local storage verifies it: the canonical JSON of the stored dto,
 * verified with the signature of its stored metadata and the given public key, the account public key by default.
 * @param {object} storedAccountDto The account dto read from the storage
 * @param {string} [armoredPublicKey] The public key, the account public key by default
 * @returns {Promise<boolean>}
 */
export const verifyStoredAccountSignature = async (
  storedAccountDto,
  armoredPublicKey = storedAccountDto.user_public_armored_key,
) => {
  const metadataDto = await readStoredAccountMetadata(storedAccountDto);
  const message = await OpenpgpAssertion.createMessageOrFail(CanonicalJsonUtils.stringify(storedAccountDto));
  const signature = await OpenpgpAssertion.readSignatureOrFail(metadataDto?.signature);
  const verificationKey = await OpenpgpAssertion.readKeyOrFail(armoredPublicKey);
  try {
    await VerifyMessageService.verifyDetachedSignatureMessage(message, signature, [verificationKey]);
    return true;
  } catch {
    return false;
  }
};
