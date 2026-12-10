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
 * @since         3.9.0
 */
import "../../../../../test/mocks/mockSsoDataStorage";
import MockExtension from "../../../../../test/mocks/mockExtension";
import AppInitController from "./appInitController";
import SsoKitTemporaryStorageService from "../../service/session_storage/ssoKitTemporaryStorageService";
import SsoDataStorage from "../../service/indexedDB_storage/ssoDataStorage";
import { v4 as uuid } from "uuid";
import { enableFetchMocks } from "jest-fetch-mock";
import { mockApiResponse } from "../../../../../test/mocks/mockApiResponse";
import { generateSsoKitServerData } from "../../model/entity/sso/ssoKitServerPart.test.data";
import SsoKitClientPartEntity from "../../model/entity/sso/ssoKitClientPartEntity";
import { clientSsoKit } from "../../model/entity/sso/ssoKitClientPart.test.data";
import AzureSsoSettingsEntity from "passbolt-styleguide/src/shared/models/entity/ssoSettings/AzureSsoSettingsEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import FindAndUpdateUserSettingsService from "../../service/userSettings/findAndUpdateUserSettingsService";

beforeEach(() => {
  enableFetchMocks();
});

describe("AppInitController", () => {
  let account, apiClientOptions;

  beforeEach(() => {
    account = new AccountEntity(defaultAccountDto());
    apiClientOptions = defaultApiClientOptions();
  });

  describe("AppInitController::main", () => {
    it("Should find and update the user settings.", async () => {
      expect.assertions(2);
      await MockExtension.withConfiguredAccount();
      jest.spyOn(FindAndUpdateUserSettingsService.prototype, "findAndUpdate").mockImplementation(async () => {});
      jest.spyOn(SsoKitTemporaryStorageService, "getAndFlush").mockImplementation(() => null);

      const controller = new AppInitController(account, apiClientOptions);
      await controller.main();

      expect(FindAndUpdateUserSettingsService.prototype.findAndUpdate).toHaveBeenCalledTimes(1);
      expect(SsoDataStorage.updateLocalKitIdWith).not.toHaveBeenCalled();
    });

    it("Should not block the initialization if the user settings cannot be found and updated.", async () => {
      expect.assertions(1);
      await MockExtension.withConfiguredAccount();
      jest.spyOn(console, "error").mockImplementation(() => {});
      jest.spyOn(FindAndUpdateUserSettingsService.prototype, "findAndUpdate").mockImplementation(async () => {
        throw new Error("This is really bad");
      });
      jest.spyOn(SsoKitTemporaryStorageService, "getAndFlush").mockImplementation(() => null);

      const controller = new AppInitController(account, apiClientOptions);

      await expect(controller.main()).resolves.not.toThrow();
    });

    it("Should sync the SSO kit if any.", async () => {
      expect.assertions(3);
      await MockExtension.withConfiguredAccount();

      const ssoClientKitDto = await clientSsoKit({ provider: AzureSsoSettingsEntity.PROVIDER_ID });
      delete ssoClientKitDto.id; // let's ensure there is no id for this test
      const storedSsoKit = new SsoKitClientPartEntity(ssoClientKitDto);
      SsoDataStorage.setMockedData(storedSsoKit.toDbSerializableObject());

      const storedServerSsoKit = { data: await generateSsoKitServerData({}) };
      const ssoKitServerResponse = Object.assign({}, storedServerSsoKit, { id: uuid() });

      jest.spyOn(FindAndUpdateUserSettingsService.prototype, "findAndUpdate").mockImplementation(async () => {});
      jest.spyOn(SsoKitTemporaryStorageService, "getAndFlush").mockImplementation(async () => storedServerSsoKit);

      jest.spyOn(browser.cookies, "get").mockImplementationOnce(() => ({ value: "csrf-token" }));
      fetch.doMockOnceIf(new RegExp("/sso/keys.json"), async (req) => {
        const body = JSON.parse(await req.text());
        expect(body).toStrictEqual(storedServerSsoKit);
        return mockApiResponse(ssoKitServerResponse);
      });

      const controller = new AppInitController(account, apiClientOptions);
      await controller.main();

      const expectedSsoKitClientPartEntity = new SsoKitClientPartEntity({
        ...ssoClientKitDto,
        id: ssoKitServerResponse.id,
      });

      expect(SsoDataStorage.updateLocalKitIdWith).toHaveBeenCalledTimes(1);
      expect(SsoDataStorage.updateLocalKitIdWith).toHaveBeenCalledWith(expectedSsoKitClientPartEntity);
    });
  });
});
