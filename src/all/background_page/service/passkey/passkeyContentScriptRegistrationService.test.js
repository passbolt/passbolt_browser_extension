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
import PasskeyContentScriptRegistrationService from "./passkeyContentScriptRegistrationService";

describe("PasskeyContentScriptRegistrationService", () => {
  const matches = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"];
  const bridgeScript = {
    id: "passkey-bridge",
    js: ["contentScripts/js/dist/passkey-bridge/passkey-bridge.js"],
    world: "ISOLATED",
    matches,
    runAt: "document_start",
  };
  const pagePatchScript = {
    id: "passkey-page-patch",
    js: ["contentScripts/js/dist/passkey-page-patch/passkey-page-patch.js"],
    world: "MAIN",
    matches,
    runAt: "document_start",
  };
  let registeredScripts;

  /**
   * Let the injection into the open tabs run: reconcile does not wait for it.
   * @returns {Promise<void>}
   */
  const waitForTheInjection = () => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    jest.clearAllMocks();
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
    it("should register the bridge and the hook", async () => {
      expect.assertions(2);

      await PasskeyContentScriptRegistrationService.reconcile();

      expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([bridgeScript, pagePatchScript]);
      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    });

    it("should leave the registration as it is when both scripts are registered already", async () => {
      expect.assertions(3);
      registeredScripts = [bridgeScript, pagePatchScript];

      await PasskeyContentScriptRegistrationService.reconcile();
      await waitForTheInjection();

      expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
      expect(browser.scripting.unregisterContentScripts).not.toHaveBeenCalled();
      expect(browser.tabs.query).not.toHaveBeenCalled();
    });

    it("should register both scripts again when only one is registered", async () => {
      expect.assertions(2);
      registeredScripts = [bridgeScript];

      await PasskeyContentScriptRegistrationService.reconcile();

      expect(browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ["passkey-bridge"] });
      expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([bridgeScript, pagePatchScript]);
    });

    it("should inject both scripts into the top frame of the open tabs once it registered them", async () => {
      expect.assertions(3);
      browser.tabs.query.mockResolvedValue([{ id: 1 }, { id: 2 }]);

      await PasskeyContentScriptRegistrationService.reconcile();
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
      browser.tabs.query.mockResolvedValue([{ id: 1 }, { id: 2 }]);
      browser.scripting.executeScript.mockRejectedValueOnce(new Error("Cannot access contents of the page."));

      await PasskeyContentScriptRegistrationService.reconcile();
      await waitForTheInjection();

      expect(browser.scripting.executeScript).toHaveBeenCalledTimes(4);
      expect(console.error).not.toHaveBeenCalled();
    });

    it("should not wait for the injection into the open tabs, so a slow tab holds neither the lock nor the caller", async () => {
      expect.assertions(2);
      browser.tabs.query.mockResolvedValue([{ id: 1 }]);
      browser.scripting.executeScript.mockReturnValue(new Promise(() => {}));

      await PasskeyContentScriptRegistrationService.reconcile();
      registeredScripts = [];
      await PasskeyContentScriptRegistrationService.reconcile();

      expect(browser.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
      expect(browser.scripting.executeScript).toHaveBeenCalled();
    });

    it("should log a failed lookup of the open tabs", async () => {
      expect.assertions(1);
      const error = new Error("tabs.query failed");
      browser.tabs.query.mockRejectedValue(error);

      await PasskeyContentScriptRegistrationService.reconcile();
      await waitForTheInjection();

      expect(console.error).toHaveBeenCalledWith(error);
    });

    it("should not throw when the registration fails, so the caller's flow continues", async () => {
      expect.assertions(2);
      const error = new Error("Duplicate script ID");
      browser.scripting.registerContentScripts.mockRejectedValue(error);

      await expect(PasskeyContentScriptRegistrationService.reconcile()).resolves.toBeUndefined();
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });
});
