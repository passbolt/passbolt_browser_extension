/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         3.6.0
 */

import { enableFetchMocks } from "jest-fetch-mock";
import CompleteRecoverController from "./completeRecoverController";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import { mockApiResponse } from "../../../../../test/mocks/mockApiResponse";
import { withSecurityTokenAccountRecoverDto } from "../../model/entity/account/accountRecoverEntity.test.data";
import AccountRecoverEntity from "../../model/entity/account/accountRecoverEntity";
import User from "../../model/user";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import Keyring from "../../model/keyring";
import AccountTemporarySessionStorageService from "../../service/sessionStorage/accountTemporarySessionStorageService";
import ToolbarService from "../../service/toolbar/toolbarService";
import AccountEntity from "../../model/entity/account/accountEntity";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { verifyStoredAccountSignature } from "../../service/local_storage/accountLocalStorage.test.data";
import FlushAllOfflineOPFSStoreService from "../../service/offline/flushAllOfflineOPFSStoreService";

// Reset the modules before each test.
beforeEach(() => {
  enableFetchMocks();
  jest.clearAllMocks();
});

describe("CompleteRecoverController", () => {
  describe("CompleteRecoverController::exec", () => {
    it("Should complete the recover.", async () => {
      const account = new AccountRecoverEntity(withSecurityTokenAccountRecoverDto());
      jest
        .spyOn(AccountTemporarySessionStorageService, "get")
        .mockImplementationOnce(() => ({ account: account, passphrase: pgpKeys.ada.passphrase }));
      const controller = new CompleteRecoverController(
        { port: { _port: { name: "test" } } },
        null,
        defaultApiClientOptions(),
      );
      jest.spyOn(ToolbarService, "setQuickaccessPopup").mockImplementation(() => {});
      jest.spyOn(FlushAllOfflineOPFSStoreService, "exec");

      // Mock API complete request.
      fetch.doMockOnce(() => mockApiResponse());

      expect.assertions(7);
      await controller.exec();
      // The user account should have been configured in account no storage and not in legacy storage.
      const expectedAccount = new AccountEntity(account.toDto(AccountRecoverEntity.ALL_CONTAIN_OPTIONS));
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto).toStrictEqual({
        ...expectedAccount.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        signature: expect.any(String),
      });
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
      expect(() => User.getInstance().get()).toThrow("The user is not set");

      const keyring = new Keyring();
      const keyringPrivateKey = await OpenpgpAssertion.readKeyOrFail(keyring.findPrivate().armoredKey);
      const keyringPublicKey = await OpenpgpAssertion.readKeyOrFail(keyring.findPublic(account.userId).armoredKey);
      const accountPrivateKey = await OpenpgpAssertion.readKeyOrFail(account.userPrivateArmoredKey);
      const accountPublicKey = await OpenpgpAssertion.readKeyOrFail(account.userPublicArmoredKey);
      const keyringPrivateFingerprint = keyringPrivateKey.getFingerprint().toUpperCase();
      const accountPrivateFingerprint = accountPrivateKey.getFingerprint().toUpperCase();
      const keyringPublicFingerprint = keyringPublicKey.getFingerprint().toUpperCase();
      const accountPublicFingerprint = accountPublicKey.getFingerprint().toUpperCase();
      expect(keyringPrivateFingerprint).toStrictEqual(accountPrivateFingerprint);
      expect(keyringPublicFingerprint).toStrictEqual(accountPublicFingerprint);
      expect(keyringPublicFingerprint).toStrictEqual(keyringPrivateFingerprint);

      expect(ToolbarService.setQuickaccessPopup).toHaveBeenCalledTimes(1);
      expect(FlushAllOfflineOPFSStoreService.exec).toHaveBeenCalledTimes(1);
    });

    it("Should not add the account to the local storage if the complete API request fails.", async () => {
      const account = new AccountRecoverEntity(withSecurityTokenAccountRecoverDto());
      jest
        .spyOn(AccountTemporarySessionStorageService, "get")
        .mockImplementationOnce(() => ({ account: account, passphrase: pgpKeys.ada.passphrase }));
      const controller = new CompleteRecoverController(
        { port: { _port: { name: "test" } } },
        null,
        defaultApiClientOptions(),
      );

      // Mock API complete request.
      fetch.doMockOnce(() => Promise.reject());

      jest.spyOn(FlushAllOfflineOPFSStoreService, "exec");
      const promise = controller.exec();

      expect.assertions(3);
      await expect(promise).rejects.toThrow();
      expect(await AccountLocalStorage.getActiveAccount()).toBeUndefined();
      expect(FlushAllOfflineOPFSStoreService.exec).not.toHaveBeenCalled();
    });
  });
});
