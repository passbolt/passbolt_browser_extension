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

import AccountEntity from "../../model/entity/account/accountEntity";
import { enableFetchMocks } from "jest-fetch-mock";
import { mockApiResponse, mockApiResponseError } from "../../../../../test/mocks/mockApiResponse";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import FindAndUpdateUserSettingsService from "./findAndUpdateUserSettingsService";
import LocaleLocalStorage from "../local_storage/localeLocalStorage";
import ThemeLocalStorage from "../local_storage/themeLocalStorage";
import {
  accountSettingsService_localeDto,
  accountSettingsService_midgarThemeDto,
} from "../api/accountSettings/accountSettingsService.test.data";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import ChangeThemeEntity from "../../model/entity/theme/change/ChangeThemeEntity";
import LocaleEntity from "../../model/entity/locale/localeEntity";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";

beforeEach(() => {
  enableFetchMocks();
  jest.clearAllMocks();
});

describe("FindAndUpdateUserSettingsService", () => {
  let account, service, localeLocalStorage, themeLocalStorage;

  beforeEach(async () => {
    account = new AccountEntity(defaultAccountDto());
    service = new FindAndUpdateUserSettingsService(account, defaultApiClientOptions());
    localeLocalStorage = new LocaleLocalStorage(account);
    themeLocalStorage = new ThemeLocalStorage(account);
    // flush the account related storage before each run.
    await localeLocalStorage.flush();
    await themeLocalStorage.flush();
  });

  describe("::findAndUpdate", () => {
    it("stores the locale and the theme returned by the API in the localstorage", async () => {
      expect.assertions(2);
      const dtos = [accountSettingsService_midgarThemeDto(), accountSettingsService_localeDto()];
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponse(dtos));

      await service.findAndUpdate();

      expect(await localeLocalStorage.getData()).toEqual({ locale: "en-UK" });
      expect(await themeLocalStorage.getData()).toEqual({ name: "midgar" });
    });

    it("does not update the local storage for a setting not returned by the API", async () => {
      expect.assertions(2);
      await themeLocalStorage.setData(new ChangeThemeEntity({ name: "solarized_dark" }));
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponse([accountSettingsService_localeDto()]));

      await service.findAndUpdate();

      expect(await localeLocalStorage.getData()).toEqual({ locale: "en-UK" });
      expect(await themeLocalStorage.getData()).toEqual({ name: "solarized_dark" });
    });
    it("throws and does not update the local storage if the API call fails", async () => {
      expect.assertions(3);
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponseError(500, "Something went wrong"));

      await expect(service.findAndUpdate()).rejects.toThrow(PassboltApiFetchError);
      expect(await localeLocalStorage.getData()).toBeUndefined();
      expect(await themeLocalStorage.getData()).toBeUndefined();
    });
    it("stores the theme and keeps the previous locale if the locale returned by the API is invalid", async () => {
      expect.assertions(3);
      await localeLocalStorage.setData(new LocaleEntity({ locale: "fr-FR" }));
      jest.spyOn(console, "error").mockImplementation(() => {});
      const dtos = [accountSettingsService_localeDto({ value: "en" }), accountSettingsService_midgarThemeDto()];
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponse(dtos));

      await service.findAndUpdate();

      expect(await localeLocalStorage.getData()).toEqual({ locale: "fr-FR" });
      expect(await themeLocalStorage.getData()).toEqual({ name: "midgar" });
      expect(console.error).toHaveBeenCalledWith(expect.any(EntityValidationError));
    });

    it("stores the locale and keeps the previous theme if the themereturned by the API is invalid", async () => {
      expect.assertions(3);
      await themeLocalStorage.setData(new ChangeThemeEntity({ name: "solarized_dark" }));
      jest.spyOn(console, "error").mockImplementation(() => {});
      const dtos = [accountSettingsService_localeDto(), accountSettingsService_midgarThemeDto({ value: "." })];
      fetch.doMockOnceIf(/account\/settings\.json/, () => mockApiResponse(dtos));

      await service.findAndUpdate();

      expect(await localeLocalStorage.getData()).toEqual({ locale: "en-UK" });
      expect(await themeLocalStorage.getData()).toEqual({ name: "solarized_dark" });
      expect(console.error).toHaveBeenCalledWith(expect.any(EntityValidationError));
    });
  });
});
