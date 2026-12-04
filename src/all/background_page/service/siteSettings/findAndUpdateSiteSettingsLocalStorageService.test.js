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
 * @since         6.0.0
 */
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultProSiteSettings } from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import SiteSettingsLocalStorage from "../local_storage/siteSettingsLocalStorage";
import SiteSettingsRuntimeCache from "./siteSettingsRuntimeCache";
import FindAndUpdateSiteSettingsLocalStorageService from "./findAndUpdateSiteSettingsLocalStorageService";
import UserActiveSessionEntity from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity";
import {
  defaultUserActiveSessionDto,
  offlineUserActiveSessionDto,
} from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity.test.data";
import PassboltBadResponseError from "../../error/passboltBadResponseError";
import AuthenticationStatusService from "../authenticationStatusService";
import ReconcilePasskeyContentScriptsService from "../passkey/reconcilePasskeyContentScriptsService";

const readBrowserStorage = async (storageKey) => {
  const data = await browser.storage.local.get([storageKey]);
  return data[storageKey];
};

beforeEach(() => {
  jest.clearAllMocks();
  SiteSettingsRuntimeCache.flushAll();
  SiteSettingsLocalStorage._runtimeCachedData = {};
});

describe("FindAndUpdateSiteSettingsLocalStorageService", () => {
  let account, apiClientOptions, service;

  beforeEach(async () => {
    account = new AccountEntity(defaultAccountDto());
    apiClientOptions = defaultApiClientOptions();
    service = new FindAndUpdateSiteSettingsLocalStorageService(account, apiClientOptions);
    await service.siteSettingsLocalStorage.flush();
  });

  describe("::findAndUpdateAll — runtime cache", () => {
    it("always updates SiteSettingsRuntimeCache regardless of auth status", async () => {
      expect.assertions(2);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: false })));
      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));

      const result = await service.findAndUpdateAll();

      expect(result.toDto()).toEqual(dto);
      expect(SiteSettingsRuntimeCache.get(account.id)).toEqual(dto);
    });
  });

  describe("::findAndUpdateAll — local storage gate", () => {
    it("writes SiteSettingsLocalStorage when authenticated", async () => {
      expect.assertions(2);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: true })));
      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));

      await service.findAndUpdateAll();

      expect(await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey)).toEqual(dto);
      expect(SiteSettingsLocalStorage._runtimeCachedData[service.siteSettingsLocalStorage.storageDataKey]).toEqual(dto);
    });

    it("reconciles the passkey content scripts once it stored the site settings when authenticated", async () => {
      expect.assertions(2);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: true })));
      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));
      let storedWhenReconciled;
      jest.spyOn(ReconcilePasskeyContentScriptsService, "reconcile").mockImplementation(async () => {
        storedWhenReconciled = await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey);
      });

      await service.findAndUpdateAll();

      expect(ReconcilePasskeyContentScriptsService.reconcile).toHaveBeenCalledWith(account);
      expect(storedWhenReconciled).toEqual(dto);
    });

    it("does not reconcile the passkey content scripts when not authenticated", async () => {
      expect.assertions(1);
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: false })));
      jest
        .spyOn(service.findSiteSettingsService, "findSiteSettings")
        .mockResolvedValue(new SiteSettingsEntity(defaultProSiteSettings()));
      jest.spyOn(ReconcilePasskeyContentScriptsService, "reconcile");

      await service.findAndUpdateAll();

      expect(ReconcilePasskeyContentScriptsService.reconcile).not.toHaveBeenCalled();
    });

    it("does not touch SiteSettingsLocalStorage when not authenticated", async () => {
      expect.assertions(2);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: false })));

      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));

      await service.findAndUpdateAll();

      expect(await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey)).toBeUndefined();
      expect(
        SiteSettingsLocalStorage._runtimeCachedData[service.siteSettingsLocalStorage.storageDataKey],
      ).toBeUndefined();
    });

    it("does not touch SiteSettingsLocalStorage when authenticated offline", async () => {
      expect.assertions(2);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(offlineUserActiveSessionDto({ is_server_reachable: true })));

      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));

      await service.findAndUpdateAll();

      expect(await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey)).toBeUndefined();
      expect(
        SiteSettingsLocalStorage._runtimeCachedData[service.siteSettingsLocalStorage.storageDataKey],
      ).toBeUndefined();
    });

    it("should handle API errors as if the user is not authenticated", async () => {
      expect.assertions(4);

      const dto = defaultProSiteSettings();

      // An API error occured
      jest
        .spyOn(AuthenticationStatusService.prototype, "isAuthenticated")
        .mockRejectedValue(new PassboltBadResponseError());
      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockResolvedValue(new SiteSettingsEntity(dto));

      const result = await service.findAndUpdateAll();

      expect(result.toDto()).toEqual(dto);
      expect(SiteSettingsRuntimeCache.get()).toEqual(dto);
      expect(await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey)).toBeUndefined();
      expect(
        SiteSettingsLocalStorage._runtimeCachedData[service.siteSettingsLocalStorage.storageDataKey],
      ).toBeUndefined();
    });
  });

  describe("::findAndUpdateAll — concurrency", () => {
    it("coalesces concurrent calls into one API hit per account", async () => {
      expect.assertions(4);
      const dto = defaultProSiteSettings();
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: true })));

      const apiSpy = jest
        .spyOn(service.findSiteSettingsService, "findSiteSettings")
        .mockResolvedValue(new SiteSettingsEntity(dto));

      const results = await Promise.all([
        service.findAndUpdateAll(),
        service.findAndUpdateAll(),
        service.findAndUpdateAll(),
      ]);

      expect(apiSpy).toHaveBeenCalledTimes(1);
      results.forEach((r) => expect(r?.toDto()).toEqual(dto));
    });
  });

  describe("::findAndUpdateAll — error propagation", () => {
    it("propagates API errors and leaves both caches untouched", async () => {
      expect.assertions(4);
      jest
        .spyOn(service.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: true })));

      jest.spyOn(service.findSiteSettingsService, "findSiteSettings").mockRejectedValue(new Error("API down"));

      await expect(service.findAndUpdateAll()).rejects.toThrow("API down");
      expect(await readBrowserStorage(service.siteSettingsLocalStorage.storageDataKey)).toBeUndefined();
      expect(
        SiteSettingsLocalStorage._runtimeCachedData[service.siteSettingsLocalStorage.storageDataKey],
      ).toBeUndefined();
      expect(SiteSettingsRuntimeCache.get(account.id)).toBeNull();
    });
  });
});
