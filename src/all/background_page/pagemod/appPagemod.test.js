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
import { ConfigEvents } from "../event/configEvents";
import App from "./appPagemod";
import { UserEvents } from "../event/userEvents";
import { KeyringEvents } from "../event/keyringEvents";
import { AuthEvents } from "../event/authEvents";
import { SiteSettingsEvents } from "../event/siteSettingsEvents";
import { LocaleEvents } from "../event/localeEvents";
import { AppEvents } from "../event/appEvents";
import { FolderEvents } from "../event/folderEvents";
import { ResourceEvents } from "../event/resourceEvents";
import { ResourceTypeEvents } from "../event/resourceTypeEvents";
import { RoleEvents } from "../event/roleEvents";
import { SecretEvents } from "../event/secretEvents";
import { ShareEvents } from "../event/shareEvents";
import { GroupEvents } from "../event/groupEvents";
import { CommentEvents } from "../event/commentEvents";
import { ImportResourcesEvents } from "../event/importResourcesEvents";
import { ExportResourcesEvents } from "../event/exportResourcesEvents";
import { ActionLogEvents } from "../event/actionLogEvents";
import { MultiFactorAuthenticationEvents } from "../event/multiFactorAuthenticationEvents";
import { ThemeEvents } from "../event/themeEvents";
import { MobileEvents } from "../event/mobileEvents";
import { PownedPasswordEvents } from "../event/pownedPasswordEvents";
import { MfaEvents } from "../event/mfaEvents";
import BuildApiClientOptionsService from "../service/account/buildApiClientOptionsService";
import { enableFetchMocks } from "jest-fetch-mock";
import { RememberMeEvents } from "../event/rememberMeEvents";
import GetActiveAccountService from "../service/account/getActiveAccountService";
import { PermissionEvents } from "../event/permissionEvents";
import { AccountEvents } from "../event/accountEvents";
import { AppSignOutEvents } from "../event/appSignOutEvents";
import { PasskeyVerificationPreferenceEvents } from "../event/passkeyVerificationPreferenceEvents";
import UserActiveSessionEntity from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity";
import { defaultUserActiveSessionDto } from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity.test.data";
import UserApiService from "passbolt-styleguide/src/shared/services/api/user/userApiService";
import { defaultAdminUserDto } from "passbolt-styleguide/src/shared/models/entity/user/userEntity.test.data";
import AccountEntity from "../model/entity/account/accountEntity";
import { defaultAccountDto } from "../model/entity/account/accountEntity.test.data";
import GetOrFindActiveSessionService from "../service/activeSession/getOrFindActiveSessionService";
import { UserSettingsLegacyEvents } from "../event/userSettingsLegacyEvent";
import FindAndUpdateSiteSettingsLocalStorageService from "../service/siteSettings/findAndUpdateSiteSettingsLocalStorageService";
import { defaultProSiteSettings } from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";

jest.spyOn(ConfigEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(AppEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(AuthEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(FolderEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ResourceEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ResourceTypeEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(RoleEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(KeyringEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(SecretEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(SiteSettingsEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ShareEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(UserEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(GroupEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(CommentEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ImportResourcesEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ExportResourcesEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ActionLogEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(MultiFactorAuthenticationEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(ThemeEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(PasskeyVerificationPreferenceEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(LocaleEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(MobileEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(PownedPasswordEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(MfaEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(RememberMeEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(PermissionEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(AccountEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(UserSettingsLegacyEvents, "listen").mockImplementation(jest.fn());
jest.spyOn(AppSignOutEvents, "listen").mockImplementation(jest.fn());

describe("App", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    enableFetchMocks();
    jest
      .spyOn(FindAndUpdateSiteSettingsLocalStorageService.prototype, "findAndUpdateAll")
      .mockImplementation(() => new SiteSettingsEntity(defaultProSiteSettings()));
  });

  describe("App::attachEvents", () => {
    it("Should attach app events", async () => {
      expect.assertions(34);
      // data mocked
      const port = {
        _port: {
          sender: {
            tab: {
              url: "https://localhost",
            },
          },
        },
      };
      // mock functions
      jest.spyOn(browser.cookies, "get").mockImplementation(() => ({ value: "csrf-token" }));
      jest
        .spyOn(GetOrFindActiveSessionService.prototype, "getOrFind")
        .mockImplementation(async () => new UserActiveSessionEntity(defaultUserActiveSessionDto()));
      const mockedAccount = new AccountEntity(defaultAccountDto());
      const mockApiClient = BuildApiClientOptionsService.buildFromAccount(mockedAccount);
      // resource name added when UserApiService is created.
      mockApiClient.setResourceName("users");
      const adminUserDto = defaultAdminUserDto();
      jest.spyOn(GetActiveAccountService, "get").mockImplementation(() => mockedAccount);
      jest.spyOn(UserApiService.prototype, "get").mockImplementation(() => adminUserDto);
      jest.spyOn(mockedAccount, "set");
      // process
      await App.attachEvents(port);
      // expectations
      const expectedPortAndTab = { port: port, tab: port._port.sender.tab };
      expect(GetActiveAccountService.get).toHaveBeenCalledTimes(1);
      expect(UserApiService.prototype.get).toHaveBeenCalledWith(mockedAccount.userId, { role: true });
      expect(mockedAccount.set).toHaveBeenCalledWith("role_name", adminUserDto.role.name);
      expect(ConfigEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(AppEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(AuthEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(FolderEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ResourceEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ResourceTypeEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(RoleEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(KeyringEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(SecretEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(SiteSettingsEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ShareEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(UserEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(GroupEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(CommentEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ImportResourcesEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ExportResourcesEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(ActionLogEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(MultiFactorAuthenticationEvents.listen).toHaveBeenCalledWith(
        expectedPortAndTab,
        mockApiClient,
        mockedAccount,
      );
      expect(ThemeEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(LocaleEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(MobileEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(PownedPasswordEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(MfaEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(RememberMeEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(PermissionEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(AccountEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(PasskeyVerificationPreferenceEvents.listen).toHaveBeenCalledWith(
        expectedPortAndTab,
        mockApiClient,
        mockedAccount,
      );
      expect(UserSettingsLegacyEvents.listen).toHaveBeenCalledWith(expectedPortAndTab, mockApiClient, mockedAccount);
      expect(App.events).toStrictEqual([
        ConfigEvents,
        AppEvents,
        AuthEvents,
        FolderEvents,
        ResourceEvents,
        ResourceTypeEvents,
        RoleEvents,
        KeyringEvents,
        SecretEvents,
        SiteSettingsEvents,
        ShareEvents,
        UserEvents,
        GroupEvents,
        CommentEvents,
        ImportResourcesEvents,
        ExportResourcesEvents,
        ActionLogEvents,
        MultiFactorAuthenticationEvents,
        ThemeEvents,
        LocaleEvents,
        MobileEvents,
        PownedPasswordEvents,
        MfaEvents,
        RememberMeEvents,
        PermissionEvents,
        AccountEvents,
        UserSettingsLegacyEvents,
        PasskeyVerificationPreferenceEvents,
      ]);
      expect(App.mustReloadOnExtensionUpdate).toBeFalsy();
      expect(App.appName).toBe("App");
    });

    it("Should attach app sign out events", async () => {
      expect.assertions(5);
      // data mocked
      const port = {
        _port: {
          sender: {
            tab: {
              url: "https://localhost",
            },
          },
        },
      };
      // mock functions
      jest.spyOn(browser.cookies, "get").mockImplementation(() => ({ value: "csrf-token" }));
      jest
        .spyOn(GetOrFindActiveSessionService.prototype, "getOrFind")
        .mockImplementation(
          async () => new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: false })),
        );
      // process
      await App.attachEvents(port);
      // expectations
      const expectedPortAndTab = { port: port, tab: port._port.sender.tab };
      expect(AppSignOutEvents.listen).toHaveBeenCalledWith(expectedPortAndTab);
      expect(AppEvents.listen).not.toHaveBeenCalled();
      expect(App.appSignOutEvent).toStrictEqual([AppSignOutEvents]);
      expect(App.mustReloadOnExtensionUpdate).toBeFalsy();
      expect(App.appName).toBe("App");
    });
  });

  describe("App::canBeAttachedTo", () => {
    it("Should have the canBeAttachedTo not valid", async () => {
      expect.assertions(1);
      // process
      const canBeAttachedTo = await App.canBeAttachedTo({});
      // expectations
      expect(canBeAttachedTo).toBeFalsy();
    });
  });
});
