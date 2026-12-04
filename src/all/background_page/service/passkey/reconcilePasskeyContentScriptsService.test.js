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
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import {
  resourceTypesCollectionDto,
  resourceTypesV4CollectionDto,
} from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import {
  passkeyInterceptionDisabledSiteSettings,
  passkeyInterceptionEnabledSiteSettings,
  passkeyResourceTypesAbsentSiteSettings,
  passkeyResourceTypesDisabledSiteSettings,
} from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import ReconcilePasskeyContentScriptsService from "./reconcilePasskeyContentScriptsService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import ResourceTypeLocalStorage from "../local_storage/resourceTypeLocalStorage";
import SiteSettingsLocalStorage from "../local_storage/siteSettingsLocalStorage";

describe("ReconcilePasskeyContentScriptsService", () => {
  const matches = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"];
  const excludeMatches = ["https://passbolt.local/*"];
  const bridgeScript = {
    id: "passkey-bridge",
    js: ["contentScripts/js/dist/passkey-bridge/passkey-bridge.js"],
    world: "ISOLATED",
    matches,
    excludeMatches,
    runAt: "document_start",
  };
  const pagePatchScript = {
    id: "passkey-page-patch",
    js: ["contentScripts/js/dist/passkey-page-patch/passkey-page-patch.js"],
    world: "MAIN",
    matches,
    excludeMatches,
    runAt: "document_start",
  };
  let account, registeredScripts;

  /**
   * Store the conditions in the account storages, as the fetches of the app do.
   * @param {object} conditions
   * @param {object} [conditions.siteSettings] The site settings dto, none when omitted.
   * @param {Array<object>} [conditions.resourceTypes] The resource types dtos, none when omitted.
   * @returns {Promise<void>}
   */
  const storeConditions = async ({ siteSettings, resourceTypes }) => {
    if (siteSettings) {
      await new SiteSettingsLocalStorage(account).setData(new SiteSettingsEntity(siteSettings));
    }
    if (resourceTypes) {
      await new ResourceTypeLocalStorage(account).setData(new ResourceTypesCollection(resourceTypes));
    }
  };

  /**
   * Let the injection into the open tabs run: reconcile does not wait for it.
   * @returns {Promise<void>}
   */
  const waitForTheInjection = () => new Promise((resolve) => setTimeout(resolve, 0));

  /**
   * Mock the open tabs the scripts may be injected into.
   * @param {Array<object>} tabs The open tabs on the pages that may ask for a passkey.
   * @param {Array<object>} [instanceTabs] Those of them on the passbolt instance's host.
   */
  const mockOpenTabs = (tabs, instanceTabs = []) =>
    browser.tabs.query.mockImplementation(async ({ url }) => (url === excludeMatches[0] ? instanceTabs : tabs));

  const storeAllowingConditions = () =>
    storeConditions({
      siteSettings: passkeyInterceptionEnabledSiteSettings(),
      resourceTypes: resourceTypesCollectionDto(),
    });

  beforeEach(async () => {
    jest.clearAllMocks();
    account = new AccountEntity(defaultAccountDto());
    await new ResourceTypeLocalStorage(account).flush();
    registeredScripts = [];
    browser.scripting.getRegisteredContentScripts = jest.fn(async ({ ids }) =>
      registeredScripts.filter((script) => ids.includes(script.id)),
    );
    browser.scripting.registerContentScripts = jest.fn(async (scripts) => registeredScripts.push(...scripts));
    browser.scripting.unregisterContentScripts = jest.fn(async ({ ids }) => {
      registeredScripts = registeredScripts.filter((script) => !ids.includes(script.id));
    });
    jest.spyOn(browser.scripting, "executeScript").mockResolvedValue([]);
    jest.spyOn(browser.tabs, "query").mockResolvedValue([]);
  });

  afterEach(() => {
    delete browser.scripting.getRegisteredContentScripts;
    delete browser.scripting.registerContentScripts;
    delete browser.scripting.unregisterContentScripts;
    jest.restoreAllMocks();
  });

  describe("::reconcile", () => {
    it("should register the bridge and the hook when the interception and the passkey type are enabled", async () => {
      expect.assertions(2);
      await storeAllowingConditions();

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([bridgeScript, pagePatchScript]);
      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    });

    it("should leave the registration as it is when both scripts are registered already", async () => {
      expect.assertions(3);
      await storeAllowingConditions();
      registeredScripts = [bridgeScript, pagePatchScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
      expect(browser.tabs.query).not.toHaveBeenCalled();
    });

    it("should register both scripts again when only one is registered", async () => {
      expect.assertions(2);
      await storeAllowingConditions();
      registeredScripts = [bridgeScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ["passkey-bridge"] });
      expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([bridgeScript, pagePatchScript]);
    });

    it("should register both scripts again when they exclude another passbolt instance's host", async () => {
      expect.assertions(2);
      await storeAllowingConditions();
      const otherInstance = { excludeMatches: ["https://other-passbolt.example/*"] };
      registeredScripts = [
        { ...bridgeScript, ...otherInstance },
        { ...pagePatchScript, ...otherInstance },
      ];

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({
        ids: ["passkey-bridge", "passkey-page-patch"],
      });
      expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([bridgeScript, pagePatchScript]);
    });

    it.each([
      [
        "the organisation disabled the interception",
        { siteSettings: passkeyInterceptionDisabledSiteSettings(), resourceTypes: resourceTypesCollectionDto() },
      ],
      [
        "the organisation disabled the passkey resource types",
        { siteSettings: passkeyResourceTypesDisabledSiteSettings(), resourceTypes: resourceTypesCollectionDto() },
      ],
      [
        "the server does not send the passkey resource types flag",
        { siteSettings: passkeyResourceTypesAbsentSiteSettings(), resourceTypes: resourceTypesCollectionDto() },
      ],
      [
        "the passkey resource types are disabled and the resource types are not fetched yet",
        { siteSettings: passkeyResourceTypesDisabledSiteSettings() },
      ],
      [
        "the passkey type is not enabled",
        { siteSettings: passkeyInterceptionEnabledSiteSettings(), resourceTypes: resourceTypesV4CollectionDto() },
      ],
      [
        "the interception is disabled and the resource types are not fetched yet",
        { siteSettings: passkeyInterceptionDisabledSiteSettings() },
      ],
      [
        "the passkey type is not enabled and the site settings are not fetched yet",
        { resourceTypes: resourceTypesV4CollectionDto() },
      ],
    ])("should unregister the scripts when %s", async (_, conditions) => {
      expect.assertions(2);
      await storeConditions(conditions);
      registeredScripts = [bridgeScript, pagePatchScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({
        ids: ["passkey-bridge", "passkey-page-patch"],
      });
      expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
    });

    it("should unregister only the registered script, as Firefox rejects an id that is not registered", async () => {
      expect.assertions(1);
      await storeConditions({ siteSettings: passkeyInterceptionDisabledSiteSettings() });
      registeredScripts = [pagePatchScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ["passkey-page-patch"] });
    });

    it("should not unregister anything when the scripts are not registered", async () => {
      expect.assertions(1);
      await storeConditions({ siteSettings: passkeyInterceptionDisabledSiteSettings() });

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    });

    it.each([
      ["both storages are empty", {}],
      ["only the site settings allow it", { siteSettings: passkeyInterceptionEnabledSiteSettings() }],
      ["only the resource types allow it", { resourceTypes: resourceTypesCollectionDto() }],
    ])("should leave the registration as it is when %s", async (_, conditions) => {
      expect.assertions(3);
      await storeConditions(conditions);
      registeredScripts = [bridgeScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.getRegisteredContentScripts).not.toHaveBeenCalled();
      expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    });

    it("should inject both scripts into the top frame of the open tabs once it registered them", async () => {
      expect.assertions(3);
      await storeAllowingConditions();
      mockOpenTabs([{ id: 1 }, { id: 2 }]);

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(browser.tabs.query).toHaveBeenCalledWith({ url: matches });
      expect(browser.scripting.executeScript).toHaveBeenCalledTimes(4);
      expect(browser.scripting.executeScript).toHaveBeenCalledWith({
        target: { tabId: 2 },
        files: pagePatchScript.js,
        world: "MAIN",
        injectImmediately: true,
      });
    });

    it("should inject into the other open tabs when a tab refuses the scripts", async () => {
      expect.assertions(2);
      await storeAllowingConditions();
      mockOpenTabs([{ id: 1 }, { id: 2 }]);
      browser.scripting.executeScript.mockRejectedValueOnce(new Error("Cannot access contents of the page."));

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(browser.scripting.executeScript).toHaveBeenCalledTimes(4);
      expect(console.error).not.toHaveBeenCalled();
    });

    it("should not inject into the open tabs on the passbolt instance's host", async () => {
      expect.assertions(3);
      await storeAllowingConditions();
      mockOpenTabs([{ id: 1 }, { id: 2 }], [{ id: 1 }]);

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(browser.tabs.query).toHaveBeenCalledWith({ url: "https://passbolt.local/*" });
      expect(browser.scripting.executeScript).toHaveBeenCalledTimes(2);
      expect(browser.scripting.executeScript).not.toHaveBeenCalledWith(
        expect.objectContaining({ target: { tabId: 1 } }),
      );
    });

    it("should not inject into the open tabs when it unregistered the scripts", async () => {
      expect.assertions(1);
      await storeConditions({ siteSettings: passkeyInterceptionDisabledSiteSettings() });
      registeredScripts = [bridgeScript, pagePatchScript];

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(browser.tabs.query).not.toHaveBeenCalled();
    });

    it("should not wait for the injection into the open tabs, so a slow tab holds neither the lock nor the caller", async () => {
      expect.assertions(2);
      await storeAllowingConditions();
      mockOpenTabs([{ id: 1 }]);
      browser.scripting.executeScript.mockReturnValue(new Promise(() => {}));

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      registeredScripts = [];
      await ReconcilePasskeyContentScriptsService.reconcile(account);

      expect(browser.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
      expect(browser.scripting.executeScript).toHaveBeenCalled();
    });

    it("should log a failed lookup of the open tabs", async () => {
      expect.assertions(1);
      await storeAllowingConditions();
      const error = new Error("tabs.query failed");
      browser.tabs.query.mockRejectedValue(error);

      await ReconcilePasskeyContentScriptsService.reconcile(account);
      await waitForTheInjection();

      expect(console.error).toHaveBeenCalledWith(error);
    });

    it("should not throw when the registration fails, so the caller's flow continues", async () => {
      expect.assertions(2);
      await storeAllowingConditions();
      const error = new Error("Duplicate script ID");
      browser.scripting.registerContentScripts.mockRejectedValue(error);

      await expect(ReconcilePasskeyContentScriptsService.reconcile(account)).resolves.toBeUndefined();
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });
});
