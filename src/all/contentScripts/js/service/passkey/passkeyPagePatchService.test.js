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
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_PATCH_GUARD_KEY,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyChannelEnvelope from "../../../../common/passkey/passkeyChannelEnvelope";
import PasskeyPageCeremonyService from "./passkeyPageCeremonyService";
import PasskeyPageChannelService from "./passkeyPageChannelService";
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
        handle: jest.spyOn(PasskeyPageCeremonyService.prototype, "handle").mockReturnValue(answer),
      };
      jest.spyOn(PasskeyPageChannelService.prototype, "listenForChannel").mockImplementation(() => {});
    });

    it("should listen for the channel the bridge offers, once per page", () => {
      expect.assertions(1);
      PasskeyPagePatchService.install();
      PasskeyPagePatchService.install();
      expect(PasskeyPageChannelService.prototype.listenForChannel).toHaveBeenCalledTimes(1);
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
        expect(ceremonyService.handle).toHaveBeenCalledWith(requestType, original, navigator.credentials, options);
        expect(result).toBe("answered by the ceremony service");
      },
    );

    it("should patch the prototype so a fresh navigator.credentials instance is patched too", () => {
      expect.assertions(1);
      PasskeyPagePatchService.install();
      const credentials = new CredentialsContainer();
      credentials.get(defaultPasskeyGetOptions());
      expect(ceremonyService.handle.mock.contexts).toHaveLength(1);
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
      expect(ceremonyService.handle.mock.calls).toStrictEqual([["get", originalGet, navigator.credentials, options]]);
    });

    it("should not throw in a browser without CredentialsContainer", () => {
      expect.assertions(1);
      delete global.CredentialsContainer;
      expect(() => PasskeyPagePatchService.install()).not.toThrow();
    });
  });

  describe("::install with the services of the page", () => {
    let channels;

    /**
     * Offer a channel to the patch, as the bridge does, and collect what the patch sends on it.
     * @returns {{port: MessagePort, messages: Array<object>}}
     */
    const offerChannelAsTheBridge = () => {
      const channel = new MessageChannel();
      channels.push(channel);
      const messages = [];
      channel.port1.onmessage = (event) => messages.push(event.data);
      window.dispatchEvent(new MessageEvent(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, { ports: [channel.port2] }));
      return { port: channel.port1, messages };
    };

    /**
     * Let the messages already posted on the ports arrive.
     * @returns {Promise<void>}
     */
    const flushPortMessages = async () => {
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    };

    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      channels = [];
      const pageWindow = new EventTarget();
      window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
      window.dispatchEvent = pageWindow.dispatchEvent.bind(pageWindow);
      window.origin = "https://localhost";
      window.isSecureContext = true;
      PasskeyPagePatchService.install();
    });

    afterEach(() => {
      for (const channel of channels) {
        channel.port1.close();
        channel.port2.close();
      }
      delete window.addEventListener;
      delete window.dispatchEvent;
      delete window.origin;
      delete window.isSecureContext;
      jest.useRealTimers();
    });

    it("should ask passbolt on the channel the bridge offers, then hand the call back to the browser when passbolt steps aside", async () => {
      expect.assertions(3);
      const bridge = offerChannelAsTheBridge();
      const options = defaultPasskeyGetOptions();
      const call = navigator.credentials.get(options);
      await flushPortMessages();
      const request = bridge.messages.at(-1);
      expect(request).toEqual(
        PasskeyChannelEnvelope.build(request.messageId, PASSKEY_CHANNEL_EVENT.GET, {
          data: { requestType: "get", mediation: undefined, publicKey: options.publicKey },
        }),
      );
      bridge.port.postMessage(
        PasskeyChannelEnvelope.build(
          request.messageId,
          PASSKEY_CHANNEL_EVENT.ANSWER,
          PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
        ),
      );
      await expect(call).resolves.toBe("got");
      expect(originalGet.mock.contexts[0]).toBe(navigator.credentials);
    });
  });
});
