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
import {
  PASSKEY_PATCH_GUARD_KEY,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_STEP_ASIDE_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyPageCeremonyService from "./passkeyPageCeremonyService";
import PasskeyPagePatchService from "./passkeyPagePatchService";
import { defaultPasskeyCreateOptions, defaultPasskeyGetOptions } from "./passkeyPagePatchService.test.data";

describe("PasskeyPagePatchService", () => {
  let originalCreate, originalGet;

  beforeEach(() => {
    originalCreate = jest.fn().mockResolvedValue("created");
    originalGet = jest.fn().mockResolvedValue("got");
    global.CredentialsContainer = class CredentialsContainer {};
    CredentialsContainer.prototype.create = originalCreate;
    CredentialsContainer.prototype.get = originalGet;
    Object.defineProperty(navigator, "credentials", { value: new CredentialsContainer(), configurable: true });
  });

  afterEach(() => {
    delete global.CredentialsContainer;
    jest.restoreAllMocks();
  });

  describe("::install", () => {
    let ceremonyService;

    beforeEach(() => {
      // The calls of the ceremony service the patch builds.
      const answer = "answered by the ceremony service";
      ceremonyService = {
        create: jest.spyOn(PasskeyPageCeremonyService.prototype, "create").mockReturnValue(answer),
        get: jest.spyOn(PasskeyPageCeremonyService.prototype, "get").mockReturnValue(answer),
      };
    });

    it.each([
      ["create", defaultPasskeyCreateOptions],
      ["get", defaultPasskeyGetOptions],
    ])(
      "should hand every %s call to the ceremony service, with the browser's own function and the container",
      (requestType, build) => {
        expect.assertions(2);
        PasskeyPagePatchService.install();
        const options = build();
        const result = navigator.credentials[requestType](options);
        const original = requestType === "create" ? originalCreate : originalGet;
        expect(ceremonyService[requestType]).toHaveBeenCalledWith(original, navigator.credentials, options);
        expect(result).toBe("answered by the ceremony service");
      },
    );

    it("should patch the prototype so a fresh navigator.credentials instance is patched too", () => {
      expect.assertions(1);
      PasskeyPagePatchService.install();
      const credentials = new CredentialsContainer();
      credentials.get(defaultPasskeyGetOptions());
      expect(ceremonyService.get.mock.contexts).toHaveLength(1);
    });

    it("should mark the prototype with a guard that cannot be enumerated or changed", () => {
      expect.assertions(1);
      PasskeyPagePatchService.install();
      const guard = Object.getOwnPropertyDescriptor(
        CredentialsContainer.prototype,
        Symbol.for(PASSKEY_PATCH_GUARD_KEY),
      );
      expect(guard).toStrictEqual({ value: true, writable: false, enumerable: false, configurable: false });
    });

    it("should not wrap the browser's calls again when it is injected a second time", () => {
      expect.assertions(1);
      PasskeyPagePatchService.install();
      PasskeyPagePatchService.install();
      const options = defaultPasskeyGetOptions();
      navigator.credentials.get(options);
      // Wrapped twice, the call would reach the ceremony service with the first wrapper instead of the browser's get.
      expect(ceremonyService.get.mock.calls).toStrictEqual([[originalGet, navigator.credentials, options]]);
    });

    it("should not throw in a browser without CredentialsContainer", () => {
      expect.assertions(1);
      delete global.CredentialsContainer;
      expect(() => PasskeyPagePatchService.install()).not.toThrow();
    });
  });

  describe("::install with the services of the page", () => {
    let bridgePorts;

    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      bridgePorts = [];
      window.location.origin = "https://localhost";
      window.origin = "https://localhost";
      window.isSecureContext = true;
      window.postMessage = jest.fn((message, targetOrigin, transfer) => bridgePorts.push(transfer[0]));
      PasskeyPagePatchService.install();
    });

    afterEach(() => {
      for (const bridgePort of bridgePorts) {
        bridgePort.close();
      }
      delete window.postMessage;
      delete window.location.origin;
      delete window.origin;
      delete window.isSecureContext;
      jest.useRealTimers();
    });

    it("should ask passbolt through the bridge, then hand the call back to the browser when passbolt steps aside", async () => {
      expect.assertions(3);
      const options = defaultPasskeyGetOptions();
      const call = navigator.credentials.get(options);
      expect(window.postMessage.mock.calls[0][0]).toStrictEqual({
        type: PASSKEY_REQUEST_TYPE,
        version: PASSKEY_PROTOCOL_VERSION,
        requestType: "get",
        mediation: undefined,
        publicKey: options.publicKey,
      });
      bridgePorts[0].postMessage(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(call).resolves.toBe("got");
      expect(originalGet.mock.contexts[0]).toBe(navigator.credentials);
    });
  });
});
