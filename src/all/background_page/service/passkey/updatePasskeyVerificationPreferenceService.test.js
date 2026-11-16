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
import { mockApiResponse, mockApiResponseError } from "../../../../../test/mocks/mockApiResponse";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { passkeyVerificationAccountSettingDto } from "../api/accountSettings/passkeyVerificationPreferenceApiService.test.data";
import UpdatePasskeyVerificationPreferenceService from "./updatePasskeyVerificationPreferenceService";

describe("UpdatePasskeyVerificationPreferenceService", () => {
  let service;

  beforeEach(async () => {
    enableFetchMocks();
    fetch.resetMocks();
    service = new UpdatePasskeyVerificationPreferenceService(
      new AccountEntity(defaultAccountDto()),
      defaultApiClientOptions(),
    );
    await service.passkeyVerificationPreferenceLocalStorage.flush();
  });

  describe("::update", () => {
    it("saves the preference in the account settings and stores it", async () => {
      expect.assertions(2);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponse(passkeyVerificationAccountSettingDto({ value: "non_strict" })),
      );

      const preference = await service.update(new PasskeyVerificationPreferenceEntity({ value: "non_strict" }));

      expect(preference).toEqual(new PasskeyVerificationPreferenceEntity({ value: "non_strict" }));
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toEqual({
        value: "non_strict",
      });
    });

    it("stores nothing when the API refuses the preference", async () => {
      expect.assertions(2);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponseError(400, "This is not a valid passkey verification."),
      );

      await expect(service.update(new PasskeyVerificationPreferenceEntity({ value: "strict" }))).rejects.toThrow(
        PassboltApiFetchError,
      );
      await expect(service.passkeyVerificationPreferenceLocalStorage.getData()).resolves.toBeUndefined();
    });

    it("throws a TypeError if the parameter is not a PasskeyVerificationPreferenceEntity", async () => {
      expect.assertions(1);
      await expect(service.update({ value: "strict" })).rejects.toThrow(TypeError);
    });
  });
});
