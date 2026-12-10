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
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import FindAndUpdatePasskeyVerificationPreferenceLocalStorageService from "./findAndUpdatePasskeyVerificationPreferenceLocalStorageService";

describe("FindAndUpdatePasskeyVerificationPreferenceLocalStorageService", () => {
  let service;

  beforeEach(async () => {
    service = new FindAndUpdatePasskeyVerificationPreferenceLocalStorageService(
      new AccountEntity(defaultAccountDto()),
      defaultApiClientOptions(),
    );
    await service.passkeyVerificationPreferenceLocalStorage.flush();
  });

  describe("::findAndUpdate", () => {
    it("finds the preference and stores it", async () => {
      expect.assertions(2);
      const preference = new PasskeyVerificationPreferenceEntity({ value: "non_strict" });
      jest.spyOn(service.findPasskeyVerificationPreferenceService, "find").mockResolvedValue(preference);

      await expect(service.findAndUpdate()).resolves.toEqual(preference);
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toEqual({
        value: "non_strict",
      });
    });

    it("returns null and stores nothing when the user has not chosen yet", async () => {
      expect.assertions(2);
      jest.spyOn(service.findPasskeyVerificationPreferenceService, "find").mockResolvedValue(null);

      await expect(service.findAndUpdate()).resolves.toBeNull();
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toBeUndefined();
    });

    it("waits for an update in progress and returns what it stored", async () => {
      expect.assertions(3);
      let resolveFind;
      jest
        .spyOn(service.findPasskeyVerificationPreferenceService, "find")
        .mockImplementation(() => new Promise((resolve) => (resolveFind = resolve)));

      const firstCall = service.findAndUpdate();
      const secondCall = service.findAndUpdate();
      resolveFind(new PasskeyVerificationPreferenceEntity({ value: "strict" }));

      await expect(firstCall).resolves.toEqual(new PasskeyVerificationPreferenceEntity({ value: "strict" }));
      await expect(secondCall).resolves.toEqual(new PasskeyVerificationPreferenceEntity({ value: "strict" }));
      expect(service.findPasskeyVerificationPreferenceService.find).toHaveBeenCalledTimes(1);
    });
  });
});
