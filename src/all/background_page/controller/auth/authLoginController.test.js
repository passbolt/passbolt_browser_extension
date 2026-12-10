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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import SsoDataStorage from "../../service/indexedDB_storage/ssoDataStorage";
import GenerateSsoKitService from "../../service/sso/generateSsoKitService";
import AuthLoginController from "./authLoginController";
import { enableFetchMocks } from "jest-fetch-mock";
import { anonymousSiteSettings } from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import GetOrFindSiteSettingsService from "../../service/siteSettings/getOrFindSiteSettingsService";
import { mockApiResponse } from "../../../../../test/mocks/mockApiResponse";
import { defaultEmptySettings, withAzureSsoSettings } from "../sso/getCurrentSsoSettingsController.test.data";
import { clientSsoKit } from "../../model/entity/sso/ssoKitClientPart.test.data";
import PostLoginService from "../../service/auth/postLoginService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import AccountTemporarySessionStorageService from "../../service/sessionStorage/accountTemporarySessionStorageService";
import KeepSessionAliveService from "../../service/session_storage/keepSessionAliveService";
import MigrateUserAccountService from "../../service/account/migrateUserAccountService";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";

beforeEach(async () => {
  enableFetchMocks();
  jest.clearAllMocks();
  await MockExtension.withConfiguredAccount();
  jest
    .spyOn(GetOrFindSiteSettingsService.prototype, "getOrFind")
    .mockImplementation(() => new SiteSettingsEntity(anonymousSiteSettings()));
});

describe("AuthLoginController", () => {
  describe("AuthLoginController::exec", () => {
    const passphrase = "ada@passbolt.com";
    const mockOrganisationSettings = (withSsoEnabled = true) => {
      const organizationSettings = anonymousSiteSettings();
      organizationSettings.passbolt.plugins.sso = {
        enabled: withSsoEnabled,
      };
      jest
        .spyOn(GetOrFindSiteSettingsService.prototype, "getOrFind")
        .mockImplementation(() => new SiteSettingsEntity(organizationSettings));
    };

    const mockOrganisationSettingsSsoSettings = (ssoSettings) => {
      fetch.doMockOnceIf(new RegExp("/sso/settings/current.json"), () => mockApiResponse(ssoSettings));
    };

    describe.each([
      { scenario: "remember me true", passphrase: passphrase, rememberMe: true, shouldRefreshCurrentTab: true },
      {
        scenario: "remember me true, no tab refresh",
        passphrase: passphrase,
        rememberMe: true,
        shouldRefreshCurrentTab: false,
      },
      { scenario: "remember me false", passphrase: passphrase, rememberMe: false, shouldRefreshCurrentTab: true },
      {
        scenario: "remember me false, no tab refresh",
        passphrase: passphrase,
        rememberMe: false,
        shouldRefreshCurrentTab: false,
      },
    ])("Should sign-in the user with account migration.", (test) => {
      it(`Sign in with ${test.scenario}`, async () => {
        mockOrganisationSettings(false);

        const account = new AccountEntity(defaultAccountDto());
        const controller = new AuthLoginController({ tab: { id: 1 } }, null, defaultApiClientOptions(), account);

        jest
          .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
          .mockImplementationOnce(jest.fn());
        jest.spyOn(PassphraseStorageService, "set").mockImplementation(async () => {});
        jest.spyOn(PostLoginService, "exec").mockImplementation(async () => {});
        jest.spyOn(browser.tabs, "update");
        jest.spyOn(AccountTemporarySessionStorageService, "remove");
        jest.spyOn(KeepSessionAliveService, "start").mockImplementation(async () => {});
        jest.spyOn(MigrateUserAccountService, "migrate").mockImplementation(async () => {});

        expect.assertions(5);

        await controller.exec(test.passphrase, test.rememberMe, test.shouldRefreshCurrentTab);
        expect(controller.authVerifyLoginChallengeService.verifyAndValidateLoginChallenge).toHaveBeenCalledWith(
          account.userKeyFingerprint,
          account.userPrivateArmoredKey,
          test.passphrase,
        );
        if (test.rememberMe) {
          expect(PassphraseStorageService.set).toHaveBeenCalledWith(test.passphrase, -1);
        } else {
          expect(PassphraseStorageService.set).toHaveBeenCalledWith(test.passphrase, 60);
        }
        if (test.shouldRefreshCurrentTab) {
          expect(browser.tabs.update).toHaveBeenCalledWith(1, { url: account.domain });
        } else {
          expect(browser.tabs.update).not.toHaveBeenCalled();
        }
        expect(MigrateUserAccountService.migrate).toHaveBeenNthCalledWith(1, account, test.passphrase);
        expect(PostLoginService.exec).toHaveBeenCalledTimes(1);
      });
    });

    it("Should sign in without account migration.", async () => {
      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController({ tab: { id: 1 } }, null, defaultApiClientOptions(), account);
      const passphrase = "ada@passbolt.com";

      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());
      jest.spyOn(PassphraseStorageService, "set").mockImplementation(async () => {});
      jest.spyOn(PostLoginService, "exec").mockImplementation(async () => {});
      jest.spyOn(browser.tabs, "update");
      jest.spyOn(KeepSessionAliveService, "start").mockImplementation(async () => {});
      jest
        .spyOn(AccountLocalStorage, "getActiveAccount")
        .mockImplementation(async () => account.toDto(AccountLocalStorage.DEFAULT_CONTAIN));
      jest.spyOn(MigrateUserAccountService, "migrate");

      expect.assertions(4);

      await controller.exec(passphrase, false, true);

      expect(PassphraseStorageService.set).toHaveBeenCalledWith(passphrase, 60);
      expect(browser.tabs.update).toHaveBeenCalledWith(1, { url: account.domain });
      expect(MigrateUserAccountService.migrate).not.toHaveBeenCalled();
      expect(PostLoginService.exec).toHaveBeenCalledTimes(1);
    });

    describe("When the user accepted a new server key on the login page", () => {
      const mockSignIn = (controller) => {
        jest
          .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
          .mockImplementation(async () => {});
        jest.spyOn(PassphraseStorageService, "set").mockImplementation(async () => {});
        jest.spyOn(PostLoginService, "exec").mockImplementation(async () => {});
        jest.spyOn(MigrateUserAccountService, "migrate").mockImplementation(async () => {});
      };

      it("Should save the new server key once the passphrase is checked.", async () => {
        expect.assertions(2);
        const account = new AccountEntity(defaultAccountDto());
        const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
        mockSignIn(controller);
        jest.spyOn(controller.checkPassphraseService, "checkPassphrase");
        jest.spyOn(controller.replaceServerKeyService, "exec").mockImplementation(async () => {});

        await controller.exec(passphrase, false, false, true);

        expect(controller.replaceServerKeyService.exec).toHaveBeenCalledWith(account, passphrase);
        expect(controller.checkPassphraseService.checkPassphrase.mock.invocationCallOrder[0]).toBeLessThan(
          controller.replaceServerKeyService.exec.mock.invocationCallOrder[0],
        );
      });

      it("Should not save the server key if the user did not accept a new one.", async () => {
        expect.assertions(1);
        const account = new AccountEntity(defaultAccountDto());
        const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
        mockSignIn(controller);
        jest.spyOn(controller.replaceServerKeyService, "exec");

        await controller.exec(passphrase, false, false, false);

        expect(controller.replaceServerKeyService.exec).not.toHaveBeenCalled();
      });

      it("Should not sign in if the new server key cannot be saved.", async () => {
        expect.assertions(2);
        const account = new AccountEntity(defaultAccountDto());
        const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
        mockSignIn(controller);
        jest
          .spyOn(controller.replaceServerKeyService, "exec")
          .mockImplementation(async () => Promise.reject(new Error("Cannot save the server key")));

        await expect(controller.exec(passphrase, false, false, true)).rejects.toThrow("Cannot save the server key");
        expect(controller.authVerifyLoginChallengeService.verifyAndValidateLoginChallenge).not.toHaveBeenCalled();
      });
    });

    it("Should throw an exception if the passphrase is not a valid.", async () => {
      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);

      expect.assertions(2);
      const promiseMissingParameter = controller.exec();
      await expect(promiseMissingParameter).rejects.toThrow("A passphrase is required.");
      const promiseInvalidTypeParameter = controller.exec(2);
      await expect(promiseInvalidTypeParameter).rejects.toThrow("The passphrase should be a string.");
    }, 10000);

    it("Should throw an exception if the provided remember me is not a valid boolean.", async () => {
      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);

      expect.assertions(1);
      const promiseInvalidTypeParameter = controller.exec("passphrase", 42);
      await expect(promiseInvalidTypeParameter).rejects.toThrow("The rememberMe should be a boolean.");
    }, 10000);

    it("Should sign-in the user and not generate an SSO kit if SSO organization settings is disabled.", async () => {
      expect.assertions(1);
      SsoDataStorage.setMockedData(null);
      jest.spyOn(GenerateSsoKitService, "generate");
      mockOrganisationSettings(false);

      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());

      await controller.exec(passphrase, true);
      expect(GenerateSsoKitService.generate).not.toHaveBeenCalled();
    });

    it("Should sign-in the user and not generate an SSO kit if SSO organization settings is enabled and a kit already exists.", async () => {
      expect.assertions(1);
      SsoDataStorage.setMockedData(await clientSsoKit());
      jest.spyOn(GenerateSsoKitService, "generate");
      mockOrganisationSettings(true);
      mockOrganisationSettingsSsoSettings(withAzureSsoSettings());

      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());

      await controller.exec(passphrase, true);
      expect(GenerateSsoKitService.generate).not.toHaveBeenCalled();
    });

    it("Should sign-in the user and generate an SSO kit if SSO organization settings is enabled and a kit is not available.", async () => {
      expect.assertions(2);
      SsoDataStorage.setMockedData(null);
      const ssoSettingsDto = withAzureSsoSettings();
      jest.spyOn(GenerateSsoKitService, "generate");
      mockOrganisationSettings(true);
      mockOrganisationSettingsSsoSettings(ssoSettingsDto);

      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());

      await controller.exec(passphrase, true);
      expect(GenerateSsoKitService.generate).toHaveBeenCalledTimes(1);
      expect(GenerateSsoKitService.generate).toHaveBeenCalledWith(passphrase, ssoSettingsDto.provider);
    });

    it("Should sign-in the user and flush SSO kit data if a kit is available locally and the SSO is not configured for the organisation.", async () => {
      expect.assertions(1);
      SsoDataStorage.setMockedData(await clientSsoKit());
      mockOrganisationSettings(true);
      mockOrganisationSettingsSsoSettings(defaultEmptySettings());

      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());

      await controller.exec(passphrase, true);
      expect(SsoDataStorage.flush).toHaveBeenCalledTimes(1);
    });

    it("Should sign-in the user and flush SSO kit data if a kit is available locally and the organization settings is disabled.", async () => {
      expect.assertions(1);
      SsoDataStorage.setMockedData(await clientSsoKit());
      mockOrganisationSettings(false);

      const account = new AccountEntity(defaultAccountDto());
      const controller = new AuthLoginController(null, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.authVerifyLoginChallengeService, "verifyAndValidateLoginChallenge")
        .mockImplementationOnce(jest.fn());

      await controller.exec(passphrase, true);
      expect(SsoDataStorage.flush).toHaveBeenCalledTimes(1);
    });
  });
});
