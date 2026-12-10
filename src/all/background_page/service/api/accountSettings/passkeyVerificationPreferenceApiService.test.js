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
import { mockApiResponse, mockApiResponseError } from "../../../../../../test/mocks/mockApiResponse";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import PasskeyVerificationPreferenceApiService from "./passkeyVerificationPreferenceApiService";
import { passkeyVerificationAccountSettingDto } from "./passkeyVerificationPreferenceApiService.test.data";

beforeEach(() => {
  enableFetchMocks();
  jest.clearAllMocks();
});

describe("PasskeyVerificationPreferenceApiService", () => {
  let service;

  beforeEach(() => {
    service = new PasskeyVerificationPreferenceApiService(defaultApiClientOptions());
  });

  it("has the correct resource name", () => {
    expect.assertions(1);
    expect(PasskeyVerificationPreferenceApiService.RESOURCE_NAME).toEqual("account/settings/passkey-verification");
  });

  describe("::find", () => {
    it("gets the passkey verification setting and returns the body", async () => {
      expect.assertions(2);
      const dto = passkeyVerificationAccountSettingDto();
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, async (req) => {
        expect(req.method).toEqual("GET");
        return mockApiResponse(dto);
      });
      const response = await service.find();
      expect(response.body).toEqual(dto);
    });

    it("returns a null body when the user has not chosen yet", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () => mockApiResponse(null));
      const response = await service.find();
      expect(response.body).toBeNull();
    });

    it("throws on API error", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponseError(500, "Something went wrong"),
      );
      await expect(service.find()).rejects.toThrow(PassboltApiFetchError);
    });
  });

  describe("::update", () => {
    it("posts the preference and returns the body", async () => {
      expect.assertions(3);
      const dto = passkeyVerificationAccountSettingDto({ value: "non_strict" });
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, async (req) => {
        expect(req.method).toEqual("POST");
        expect(JSON.parse(await req.text())).toEqual({ value: "non_strict" });
        return mockApiResponse(dto);
      });
      const response = await service.update(new PasskeyVerificationPreferenceEntity({ value: "non_strict" }));
      expect(response.body).toEqual(dto);
    });

    it("throws if the preference is not an entity", async () => {
      expect.assertions(1);
      await expect(service.update({ value: "strict" })).rejects.toThrow(TypeError);
    });

    it("throws on API error", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\/passkey-verification\.json/, () =>
        mockApiResponseError(400, "This is not a valid passkey verification."),
      );
      await expect(service.update(new PasskeyVerificationPreferenceEntity({ value: "strict" }))).rejects.toThrow(
        PassboltApiFetchError,
      );
    });
  });
});
