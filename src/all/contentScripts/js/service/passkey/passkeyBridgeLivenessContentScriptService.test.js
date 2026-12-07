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
import { PASSKEY_BRIDGE_GUARD_KEY } from "../../../../common/passkey/passkeyBridgeProtocol";

describe("PasskeyBridgeLivenessContentScriptService", () => {
  const guard = Symbol.for(PASSKEY_BRIDGE_GUARD_KEY);

  /**
   * A bridge loaded in an extension context with the given runtime, as each injection of the bridge bundle is.
   * @param {object|undefined} runtime The chrome.runtime of the context.
   * @returns {PasskeyBridgeLivenessContentScriptService}
   */
  const loadBridgeWith = (runtime) => {
    jest.replaceProperty(global, "chrome", runtime ? { runtime } : undefined);
    let service;
    jest.isolateModules(() => {
      service = require("./passkeyBridgeLivenessContentScriptService").default;
    });
    jest.restoreAllMocks();
    return service;
  };

  afterEach(() => {
    delete globalThis[guard];
  });

  describe("::isAlive", () => {
    it("should be alive while its extension context has a runtime id", () => {
      expect.assertions(1);
      expect(loadBridgeWith({ id: "extension-id" }).isAlive()).toBe(true);
    });

    it("should not be alive once its extension context lost the runtime id", () => {
      expect.assertions(1);
      const runtime = { id: "extension-id" };
      const service = loadBridgeWith(runtime);
      delete runtime.id;
      expect(service.isAlive()).toBe(false);
    });

    it("should not be alive without the chrome global", () => {
      expect.assertions(1);
      expect(loadBridgeWith(undefined).isAlive()).toBe(false);
    });
  });

  describe("::claim", () => {
    it("should claim a document no bridge serves", () => {
      expect.assertions(2);
      const service = loadBridgeWith({ id: "extension-id" });
      expect(service.claim()).toBe(true);
      expect(globalThis[guard]).toBe(service);
    });

    it("should not claim a document a live bridge serves", () => {
      expect.assertions(2);
      const firstBridge = loadBridgeWith({ id: "extension-id" });
      firstBridge.claim();
      expect(loadBridgeWith({ id: "extension-id" }).claim()).toBe(false);
      expect(globalThis[guard]).toBe(firstBridge);
    });

    it("should claim a document whose bridge lost its extension context", () => {
      expect.assertions(2);
      const previousRuntime = { id: "extension-id" };
      loadBridgeWith(previousRuntime).claim();
      delete previousRuntime.id;
      const newBridge = loadBridgeWith({ id: "extension-id" });
      expect(newBridge.claim()).toBe(true);
      expect(globalThis[guard]).toBe(newBridge);
    });
  });
});
