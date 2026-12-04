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
import { enableFetchMocks } from "jest-fetch-mock";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { mockApiResponse, mockApiResponseError } from "../../../../../test/mocks/mockApiResponse";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import { storeActiveAccount, verifyStoredAccountSignature } from "../local_storage/accountLocalStorage.test.data";
import Keyring from "../../model/keyring";
import { Uuid } from "../../utils/uuid";
import ReplaceServerKeyService from "./replaceServerKeyService";

/**
 * Mock the API serving the given server key.
 * @param {{armored_key: string, fingerprint: string}} key The served key
 */
const mockServedServerKey = (key) => {
  fetch.doMockOnceIf(/auth\/verify\.json/, () =>
    mockApiResponse({ keydata: key.armored_key, fingerprint: key.fingerprint }),
  );
};

beforeEach(async () => {
  enableFetchMocks();
  fetch.resetMocks();
  await browser.storage.local.clear();
  jest.restoreAllMocks();
});

describe("ReplaceServerKeyService", () => {
  describe("::exec", () => {
    it("Should save the served server key in the keyring, in the signed account and in the in-memory account", async () => {
      expect.assertions(4);
      // data
      const account = new AccountEntity(defaultAccountDto());
      await storeActiveAccount(account);
      mockServedServerKey({ armored_key: pgpKeys.betty.public, fingerprint: pgpKeys.betty.fingerprint });
      const service = new ReplaceServerKeyService(defaultApiClientOptions());
      // execution
      await service.exec(account, pgpKeys.ada.passphrase);
      // expectations
      const serverKey = new Keyring().findPublic(Uuid.get(account.domain));
      expect(serverKey.fingerprint.toLowerCase()).toStrictEqual(pgpKeys.betty.fingerprint.toLowerCase());
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto.server_public_armored_key).toStrictEqual(pgpKeys.betty.public);
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
      expect(account.serverPublicArmoredKey).toStrictEqual(pgpKeys.betty.public);
    });

    it("Should throw and not save anything if the served key is not a public key", async () => {
      expect.assertions(3);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      mockServedServerKey({ armored_key: pgpKeys.betty.private, fingerprint: pgpKeys.betty.fingerprint });
      const service = new ReplaceServerKeyService(defaultApiClientOptions());
      // execution
      await expect(service.exec(account, pgpKeys.ada.passphrase)).rejects.toThrow();
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
      expect(account.serverPublicArmoredKey).toStrictEqual(pgpKeys.server.public);
    });

    it("Should throw and not update the accounts if the passphrase is wrong", async () => {
      expect.assertions(3);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      mockServedServerKey({ armored_key: pgpKeys.betty.public, fingerprint: pgpKeys.betty.fingerprint });
      const service = new ReplaceServerKeyService(defaultApiClientOptions());
      // execution
      await expect(service.exec(account, "wrong passphrase")).rejects.toThrow();
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
      expect(account.serverPublicArmoredKey).toStrictEqual(pgpKeys.server.public);
    });

    it("Should throw and not save anything if the server key cannot be retrieved", async () => {
      expect.assertions(3);
      // data
      const account = new AccountEntity(defaultAccountDto());
      const storedAccountDto = await storeActiveAccount(account);
      fetch.doMockOnceIf(/auth\/verify\.json/, () => mockApiResponseError(500, "Something went wrong"));
      const service = new ReplaceServerKeyService(defaultApiClientOptions());
      // execution
      await expect(service.exec(account, pgpKeys.ada.passphrase)).rejects.toThrow("Something went wrong");
      // expectations
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(storedAccountDto);
      expect(account.serverPublicArmoredKey).toStrictEqual(pgpKeys.server.public);
    });
  });
});
