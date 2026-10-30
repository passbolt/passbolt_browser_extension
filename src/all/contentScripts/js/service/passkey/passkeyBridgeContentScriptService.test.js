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
import PasskeyBridgeContentScriptService from "./passkeyBridgeContentScriptService";
import { PASSKEY_BRIDGE_PORT_NAME, PASSKEY_STEP_ASIDE_ANSWER } from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto, mockRuntimePort } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgeContentScriptService", () => {
  let backgroundPorts;

  /**
   * Relay a request as the controller does, with a signal the test can abort.
   * @param {object} request The copied request.
   * @param {AbortController} cancelled The controller of the signal.
   * @returns {Promise<object|null>}
   */
  const relay = (request = defaultPasskeyRequestDto(), cancelled = new AbortController(), onTaken = jest.fn()) =>
    PasskeyBridgeContentScriptService.relay(request, cancelled.signal, onTaken);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    PasskeyBridgeContentScriptService.pendingRelay = null;
    PasskeyBridgeContentScriptService.latestRequestTimes = [];
    backgroundPorts = [];
    jest.spyOn(chrome.runtime, "connect").mockImplementation(() => {
      const backgroundPort = mockRuntimePort();
      backgroundPorts.push(backgroundPort);
      return backgroundPort;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("PasskeyBridgeContentScriptService::relay", () => {
    it("should send the request to the background and resolve with its answer", async () => {
      expect.assertions(3);
      const promise = relay();
      expect(chrome.runtime.connect).toHaveBeenCalledWith({ name: PASSKEY_BRIDGE_PORT_NAME });
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
      const answer = { success: true, result: { action: "step-aside" } };
      backgroundPorts[0].emitMessage(answer);
      await expect(promise).resolves.toBe(answer);
    });

    it("should tell the caller when passbolt takes the request, and keep waiting for the answer", async () => {
      expect.assertions(3);
      const onTaken = jest.fn();
      const promise = relay(defaultPasskeyRequestDto(), new AbortController(), onTaken);
      backgroundPorts[0].emitMessage({ success: true, result: { action: "taken" } });
      expect(onTaken).toHaveBeenCalledTimes(1);
      expect(backgroundPorts[0].disconnect).not.toHaveBeenCalled();
      const answer = { success: false, result: { name: "NotAllowedError" } };
      backgroundPorts[0].emitMessage(answer);
      await expect(promise).resolves.toBe(answer);
    });

    it("should ping the background every 25 seconds once passbolt took the request, until it answers", async () => {
      expect.assertions(3);
      const promise = relay();
      jest.advanceTimersByTime(25_000);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(1);
      backgroundPorts[0].emitMessage({ success: true, result: { action: "taken" } });
      jest.advanceTimersByTime(50_000);
      expect(backgroundPorts[0].postMessage.mock.calls.slice(1)).toStrictEqual([
        [{ type: "keepalive" }],
        [{ type: "keepalive" }],
      ]);
      backgroundPorts[0].emitMessage(PASSKEY_STEP_ASIDE_ANSWER);
      await promise;
      jest.advanceTimersByTime(50_000);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(3);
    });

    it("should only send the fields of a passkey request", () => {
      expect.assertions(1);
      relay(defaultPasskeyRequestDto({ origin: "https://bank.com" }));
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
    });

    it("should disconnect from the background and resolve with no answer when the hook cancels", async () => {
      expect.assertions(2);
      const cancelled = new AbortController();
      const promise = relay(defaultPasskeyRequestDto(), cancelled);
      cancelled.abort();
      await expect(promise).resolves.toBeNull();
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["conditional", "conditional", "conditional", "conditional"],
      ["optional", "optional", "optional", "optional"],
      ["conditional", "modal", "conditional", undefined],
      ["modal", "conditional", "required", "conditional"],
    ])(
      "should hand the pending %s request back to the browser when a %s one comes",
      async (_, __, pendingMediation, newMediation) => {
        expect.assertions(3);
        const pending = relay(defaultPasskeyRequestDto({ mediation: pendingMediation }));
        relay(defaultPasskeyRequestDto({ mediation: newMediation }));
        await expect(pending).resolves.toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
        expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
        expect(backgroundPorts[1].postMessage).toHaveBeenCalledTimes(1);
      },
    );

    it("should still relay a new request when the pending one's background port throws on disconnect", async () => {
      expect.assertions(2);
      const pending = relay();
      backgroundPorts[0].disconnect.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      relay();
      await expect(pending).resolves.toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledTimes(1);
    });

    it("should step aside without contacting the background beyond 5 requests per second", async () => {
      expect.assertions(3);
      for (let i = 0; i < 5; i++) {
        relay();
      }
      await expect(relay()).resolves.toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
      expect(chrome.runtime.connect).toHaveBeenCalledTimes(5);

      jest.advanceTimersByTime(1000);
      relay();
      expect(chrome.runtime.connect).toHaveBeenCalledTimes(6);
    });

    it("should step aside when the extension context is invalidated", async () => {
      expect.assertions(2);
      chrome.runtime.connect.mockImplementation(() => {
        throw new Error("Extension context invalidated.");
      });
      await expect(relay()).resolves.toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
      expect(backgroundPorts).toHaveLength(0);
    });

    it("should end the relay without an answer when another bridge of the page relays the request", async () => {
      expect.assertions(2);
      const promise = relay();
      backgroundPorts[0].emitMessage({ success: true, result: { action: "replaced" } });
      await expect(promise).resolves.toBeNull();
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it("should step aside when the background disconnects before answering", async () => {
      expect.assertions(1);
      const promise = relay();
      backgroundPorts[0].emitDisconnect();
      await expect(promise).resolves.toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should end the relay once when the background disconnects after answering", async () => {
      expect.assertions(2);
      const answer = { success: true, result: { action: "step-aside" } };
      const promise = relay();
      backgroundPorts[0].emitMessage(answer);
      backgroundPorts[0].emitDisconnect();
      await expect(promise).resolves.toBe(answer);
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    });
  });
});
