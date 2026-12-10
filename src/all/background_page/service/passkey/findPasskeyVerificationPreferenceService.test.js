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
import { passkeyVerificationAccountSettingDto } from "../api/accountSettings/passkeyVerificationPreferenceApiService.test.data";
import FindPasskeyVerificationPreferenceService from "./findPasskeyVerificationPreferenceService";

describe("FindPasskeyVerificationPreferenceService", () => {
  let service;

  beforeEach(() => {
    enableFetchMocks();
    fetch.resetMocks();
    service = new FindPasskeyVerificationPreferenceService(defaultApiClientOptions());
  });

  describe("::find", () => {
    it("returns the preference of the account setting", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponse(passkeyVerificationAccountSettingDto({ value: "non_strict" })),
      );

      await expect(service.find()).resolves.toEqual(new PasskeyVerificationPreferenceEntity({ value: "non_strict" }));
    });

    it("returns null when the user has not chosen yet", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () => mockApiResponse(null));

      await expect(service.find()).resolves.toBeNull();
    });
  });
});
