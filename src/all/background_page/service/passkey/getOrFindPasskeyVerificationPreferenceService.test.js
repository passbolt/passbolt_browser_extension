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
import { enableFetchMocks } from "jest-fetch-mock";
import { mockApiResponse } from "../../../../../test/mocks/mockApiResponse";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { passkeyVerificationAccountSettingDto } from "../api/accountSettings/passkeyVerificationPreferenceApiService.test.data";
import GetOrFindPasskeyVerificationPreferenceService from "./getOrFindPasskeyVerificationPreferenceService";

describe("GetOrFindPasskeyVerificationPreferenceService", () => {
  let service;

  beforeEach(async () => {
    enableFetchMocks();
    fetch.resetMocks();
    service = new GetOrFindPasskeyVerificationPreferenceService(
      new AccountEntity(defaultAccountDto()),
      defaultApiClientOptions(),
    );
    await service.passkeyVerificationPreferenceLocalStorage.flush();
  });

  describe("::getOrFind", () => {
    it("returns the stored preference without calling the API", async () => {
      expect.assertions(2);
      await service.passkeyVerificationPreferenceLocalStorage.setData(
        new PasskeyVerificationPreferenceEntity({ value: "non_strict" }),
      );

      const preference = await service.getOrFind();

      expect(preference.value).toEqual("non_strict");
      expect(fetch).not.toHaveBeenCalled();
    });

    it("finds the preference with the API and stores it", async () => {
      expect.assertions(2);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponse(passkeyVerificationAccountSettingDto({ value: "non_strict" })),
      );

      const preference = await service.getOrFind();

      expect(preference).toEqual(new PasskeyVerificationPreferenceEntity({ value: "non_strict" }));
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toEqual({
        value: "non_strict",
      });
    });

    it("returns null and stores nothing when the user has not chosen yet", async () => {
      expect.assertions(2);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () => mockApiResponse(null));

      await expect(service.getOrFind()).resolves.toBeNull();
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toBeUndefined();
    });
  });
});
