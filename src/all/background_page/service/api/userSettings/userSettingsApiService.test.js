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
import { mockApiResponse, mockApiResponseError } from "../../../../../../test/mocks/mockApiResponse";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PassboltResponseEntity from "passbolt-styleguide/src/shared/models/entity/apiService/PassboltResponseEntity";
import UserSettingsApiService from "./userSettingsApiService";
import {
  accountSettingsService_localeDto,
  accountSettingsService_midgarThemeDto,
} from "../accountSettings/accountSettingsService.test.data";

beforeEach(() => {
  enableFetchMocks();
  jest.clearAllMocks();
});

describe("UserSettingsApiService", () => {
  let service;

  beforeEach(() => {
    service = new UserSettingsApiService(defaultApiClientOptions());
  });

  it("has the correct resource name", () => {
    expect.assertions(1);
    expect(UserSettingsApiService.RESOURCE_NAME).toEqual("account/settings");
  });

  describe("UserSettingsApiService::findAll", () => {
    it("gets the user settings and returns a passbolt response entity", async () => {
      expect.assertions(3);
      const dtos = [accountSettingsService_midgarThemeDto(), accountSettingsService_localeDto()];
      fetch.doMockOnceIf(/account\/settings\.json/, async (req) => {
        expect(req.method).toEqual("GET");
        return mockApiResponse(dtos);
      });
      const response = await service.findAll();
      expect(response).toBeInstanceOf(PassboltResponseEntity);
      expect(response.body).toEqual(dtos);
    });

    it("throws on API error", async () => {
      expect.assertions(1);
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponseError(500, "Something went wrong"));
      await expect(service.findAll()).rejects.toThrow(PassboltApiFetchError);
    });
  });
});
