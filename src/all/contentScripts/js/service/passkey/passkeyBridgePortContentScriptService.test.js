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
import PasskeyBridgePortContentScriptService from "./passkeyBridgePortContentScriptService";
import {
  PASSKEY_BRIDGE_PORT_NAME,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_REPLACED_ANSWER,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto, mockRuntimePort } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgePortContentScriptService", () => {
  let service, handlers, backgroundPort;

  beforeEach(() => {
    jest.useFakeTimers();
    handlers = { onTaken: jest.fn(), onAnswer: jest.fn(), onDisconnect: jest.fn() };
    service = new PasskeyBridgePortContentScriptService(handlers);
    backgroundPort = mockRuntimePort();
    jest.spyOn(chrome.runtime, "connect").mockImplementation(() => backgroundPort);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("::connect", () => {
    it("should open the bridge port and send it only the fields of a passkey request", () => {
      expect.assertions(3);
      const isConnected = service.connect(defaultPasskeyRequestDto({ origin: "https://bank.com" }));
      expect(isConnected).toBe(true);
      expect(chrome.runtime.connect).toHaveBeenCalledWith({ name: PASSKEY_BRIDGE_PORT_NAME });
      expect(backgroundPort.postMessage.mock.calls).toStrictEqual([[defaultPasskeyRequestDto()]]);
    });

    it("should not open the port when the extension context is invalidated", () => {
      expect.assertions(1);
      chrome.runtime.connect.mockImplementation(() => {
        throw new Error("Extension context invalidated.");
      });
      expect(service.connect(defaultPasskeyRequestDto())).toBe(false);
    });

    it("should disconnect the port when it refuses the request", () => {
      expect.assertions(2);
      backgroundPort.postMessage.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      expect(service.connect(defaultPasskeyRequestDto())).toBe(false);
      expect(backgroundPort.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should report when passbolt takes the request, without an answer", () => {
      expect.assertions(2);
      service.connect(defaultPasskeyRequestDto());
      backgroundPort.emitMessage(PASSKEY_TAKEN_ANSWER);
      expect(handlers.onTaken).toHaveBeenCalledTimes(1);
      expect(handlers.onAnswer).not.toHaveBeenCalled();
    });

    it("should send the request in the background's format, whatever the request says of it", () => {
      expect.assertions(1);
      const { requestType, mediation, publicKey } = defaultPasskeyRequestDto();
      service.connect({ requestType, mediation, publicKey, type: "something-else", version: 2 });
      expect(backgroundPort.postMessage.mock.calls).toStrictEqual([[defaultPasskeyRequestDto()]]);
    });

    it.each([
      ["a step-aside", PASSKEY_STEP_ASIDE_ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER],
      [
        "a credential",
        { success: true, result: { action: "answer", credential: { id: "AAEC" } } },
        { success: true, error: null, data: { credential: { id: "AAEC" } } },
      ],
      [
        "an error",
        { success: false, result: { name: "InvalidStateError" } },
        { success: false, error: { name: "InvalidStateError" }, data: null },
      ],
      [
        "an error without a name",
        { success: false, result: {} },
        { success: false, error: { name: "NotAllowedError" }, data: null },
      ],
      [
        "an answer it does not know",
        { success: true, result: { action: "unknown" } },
        PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
      ],
    ])("should report %s of the background as its answer, in the channel's format", (_, message, answer) => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      backgroundPort.emitMessage(message);
      expect(handlers.onAnswer.mock.calls).toStrictEqual([[answer]]);
    });

    it("should report no answer when another bridge of the page took the request over", () => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      backgroundPort.emitMessage(PASSKEY_REPLACED_ANSWER);
      expect(handlers.onAnswer.mock.calls).toStrictEqual([[null]]);
    });

    it("should report when the port closes", () => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      backgroundPort.emitDisconnect();
      expect(handlers.onDisconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe("::keepAlive", () => {
    it("should ping the background every 25 seconds until stopped", () => {
      expect.assertions(4);
      service.connect(defaultPasskeyRequestDto());
      service.keepAlive();
      expect(service.isKeptAlive).toBe(true);
      jest.advanceTimersByTime(50_000);
      expect(backgroundPort.postMessage.mock.calls.slice(1)).toStrictEqual([
        [{ type: "keepalive" }],
        [{ type: "keepalive" }],
      ]);
      service.stopKeepAlive();
      jest.advanceTimersByTime(50_000);
      expect(backgroundPort.postMessage).toHaveBeenCalledTimes(3);
      expect(service.isKeptAlive).toBe(false);
    });

    it("should not ping twice as often when asked to keep the background alive again", () => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      service.keepAlive();
      service.keepAlive();
      jest.advanceTimersByTime(25_000);
      expect(backgroundPort.postMessage).toHaveBeenCalledTimes(2);
    });
  });

  describe("::ping", () => {
    it("should not throw when the port is already disconnected, as Firefox does", () => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      backgroundPort.postMessage.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      expect(() => service.ping()).not.toThrow();
    });
  });

  describe("::disconnect", () => {
    it("should disconnect the port", () => {
      expect.assertions(1);
      service.connect(defaultPasskeyRequestDto());
      service.disconnect();
      expect(backgroundPort.disconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        "the port is already disconnected, as Firefox does",
        () => {
          service.connect(defaultPasskeyRequestDto());
          backgroundPort.disconnect.mockImplementation(() => {
            throw new Error("Attempting to use a disconnected port object");
          });
        },
      ],
      ["the port never opened", () => {}],
    ])("should not throw when %s", (_, setUp) => {
      expect.assertions(1);
      setUp();
      expect(() => service.disconnect()).not.toThrow();
    });
  });
});
