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
import PasskeyBridgeRateLimitContentScriptService from "./passkeyBridgeRateLimitContentScriptService";
import {
  PASSKEY_BRIDGE_PORT_NAME,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_STEP_ASIDE_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto, mockRuntimePort } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgeContentScriptService", () => {
  let backgroundPorts, pageWindow;

  /**
   * Relay a request as the controller does, with a signal the test can abort.
   * @param {object} request The copied request.
   * @param {AbortController} cancelled The controller of the signal.
   * @returns {Promise<object|null>}
   */
  const relay = (request = defaultPasskeyRequestDto(), cancelled = new AbortController(), onTaken = jest.fn()) =>
    PasskeyBridgeContentScriptService.relay(request, cancelled.signal, onTaken);

  /**
   * Show or hide the page, as the browser does when the user switches tabs or windows.
   * @param {string} visibilityState "visible" or "hidden".
   */
  const setPageVisibility = (visibilityState) => {
    document.visibilityState = visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  /**
   * Show the page again from the back/forward cache.
   */
  const showPageFromBackForwardCache = () =>
    pageWindow.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    PasskeyBridgeContentScriptService.pendingRelay = null;
    PasskeyBridgeContentScriptService.rateLimitService = new PasskeyBridgeRateLimitContentScriptService();
    backgroundPorts = [];
    global.document = Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: jest.fn(() => true) });
    pageWindow = new EventTarget();
    window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
    window.removeEventListener = pageWindow.removeEventListener.bind(pageWindow);
    jest.spyOn(chrome.runtime, "connect").mockImplementation(() => {
      const backgroundPort = mockRuntimePort();
      backgroundPorts.push(backgroundPort);
      return backgroundPort;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    delete global.document;
    delete window.addEventListener;
    delete window.removeEventListener;
  });

  describe("PasskeyBridgeContentScriptService::relay", () => {
    it("should send the request to the background and resolve with its answer, in the channel's format", async () => {
      expect.assertions(3);
      const promise = relay();
      expect(chrome.runtime.connect).toHaveBeenCalledWith({ name: PASSKEY_BRIDGE_PORT_NAME });
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
      backgroundPorts[0].emitMessage({ success: true, result: { action: "answer", credential: { id: "AAEC" } } });
      await expect(promise).resolves.toStrictEqual({
        success: true,
        error: null,
        data: { credential: { id: "AAEC" } },
      });
    });

    it("should tell the caller when passbolt takes the request, and keep waiting for the answer", async () => {
      expect.assertions(3);
      const onTaken = jest.fn();
      const promise = relay(defaultPasskeyRequestDto(), new AbortController(), onTaken);
      backgroundPorts[0].emitMessage({ success: true, result: { action: "taken" } });
      expect(onTaken).toHaveBeenCalledTimes(1);
      expect(backgroundPorts[0].disconnect).not.toHaveBeenCalled();
      backgroundPorts[0].emitMessage({ success: false, result: { name: "NotAllowedError" } });
      await expect(promise).resolves.toStrictEqual({ success: false, error: { name: "NotAllowedError" }, data: null });
    });

    it("should ping the background every 25 seconds once passbolt took the request, until it answers", async () => {
      expect.assertions(3);
      const promise = relay(defaultPasskeyRequestDto({ mediation: "optional" }));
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

    it("should ping the background every 25 seconds from the start of a conditional request, until it ends", async () => {
      expect.assertions(2);
      const promise = relay(defaultPasskeyRequestDto({ mediation: "conditional" }));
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

    it("should disconnect from the background and resolve with no answer when the patch cancels", async () => {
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
        await expect(pending).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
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
      await expect(pending).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledTimes(1);
    });

    it("should step aside without contacting the background beyond 5 requests per second", async () => {
      expect.assertions(3);
      for (let i = 0; i < 5; i++) {
        relay();
      }
      await expect(relay()).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(chrome.runtime.connect).toHaveBeenCalledTimes(5);

      jest.advanceTimersByTime(1000);
      relay();
      expect(chrome.runtime.connect).toHaveBeenCalledTimes(6);
    });

    it.each([
      ["create", "required"],
      ["create", undefined],
      ["get", "optional"],
      ["get", undefined],
    ])(
      "should step aside without contacting the background when the page asks a modal %s (%s) without the focus",
      async (requestType, mediation) => {
        expect.assertions(2);
        document.hasFocus.mockReturnValue(false);
        await expect(relay(defaultPasskeyRequestDto({ requestType, mediation }))).resolves.toStrictEqual(
          PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
        );
        expect(chrome.runtime.connect).not.toHaveBeenCalled();
      },
    );

    it("should leave the pending request alone when a modal one comes without the focus", async () => {
      expect.assertions(3);
      const pending = relay();
      document.hasFocus.mockReturnValue(false);
      await relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      expect(backgroundPorts[0].disconnect).not.toHaveBeenCalled();
      expect(backgroundPorts).toHaveLength(1);
      backgroundPorts[0].emitMessage({ success: true, result: { action: "answer", credential: { id: "AAEC" } } });
      await expect(pending).resolves.toStrictEqual({
        success: true,
        error: null,
        data: { credential: { id: "AAEC" } },
      });
    });

    it("should relay a conditional request made without the focus", () => {
      expect.assertions(1);
      document.hasFocus.mockReturnValue(false);
      relay(defaultPasskeyRequestDto({ mediation: "conditional" }));
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
    });

    it("should step aside, and leave the pending request alone, when a conditional create comes without the focus", async () => {
      expect.assertions(3);
      relay();
      document.hasFocus.mockReturnValue(false);
      await expect(relay(defaultPasskeyRequestDto({ requestType: "create" }))).resolves.toStrictEqual(
        PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
      );
      expect(backgroundPorts).toHaveLength(1);
      expect(backgroundPorts[0].disconnect).not.toHaveBeenCalled();
    });

    it("should hand the pending request back to the browser when a modal one comes with the focus after one without", async () => {
      expect.assertions(3);
      const pending = relay();
      document.hasFocus.mockReturnValue(false);
      await relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      document.hasFocus.mockReturnValue(true);
      relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      await expect(pending).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts).toHaveLength(2);
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto({ mediation: "optional" }));
    });

    it("should not count the requests made without the focus toward the rate limit", async () => {
      expect.assertions(1);
      document.hasFocus.mockReturnValue(false);
      for (let i = 0; i < 6; i++) {
        await relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      }
      document.hasFocus.mockReturnValue(true);
      relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      expect(chrome.runtime.connect).toHaveBeenCalledTimes(1);
    });

    it("should step aside when the extension context is invalidated", async () => {
      expect.assertions(2);
      chrome.runtime.connect.mockImplementation(() => {
        throw new Error("Extension context invalidated.");
      });
      await expect(relay()).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts).toHaveLength(0);
    });

    it("should step aside, and not send a conditional request again, when the port refuses the request", async () => {
      expect.assertions(2);
      chrome.runtime.connect.mockImplementation(() => {
        const backgroundPort = mockRuntimePort();
        backgroundPort.postMessage.mockImplementation(() => {
          throw new Error("Attempting to use a disconnected port object");
        });
        backgroundPorts.push(backgroundPort);
        return backgroundPort;
      });
      await expect(relay()).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      setPageVisibility("hidden");
      setPageVisibility("visible");
      expect(backgroundPorts).toHaveLength(1);
    });

    it("should end the relay without an answer when another bridge of the page relays the request", async () => {
      expect.assertions(2);
      const promise = relay();
      backgroundPorts[0].emitMessage({ success: true, result: { action: "replaced" } });
      await expect(promise).resolves.toBeNull();
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it("should step aside when the background disconnects from a modal request before answering", async () => {
      expect.assertions(1);
      const promise = relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      backgroundPorts[0].emitDisconnect();
      await expect(promise).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
    });

    it("should end the relay once when the background disconnects after answering", async () => {
      expect.assertions(2);
      const promise = relay();
      backgroundPorts[0].emitMessage(PASSKEY_STEP_ASIDE_ANSWER);
      backgroundPorts[0].emitDisconnect();
      await expect(promise).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it("should send a conditional request again at once when the background disconnects without answering while the page is visible", async () => {
      expect.assertions(3);
      const promise = relay();
      backgroundPorts[0].emitDisconnect();
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
      backgroundPorts[1].emitMessage({ success: true, result: { action: "answer", credential: { id: "AAEC" } } });
      await expect(promise).resolves.toStrictEqual({
        success: true,
        error: null,
        data: { credential: { id: "AAEC" } },
      });
      expect(backgroundPorts[0].disconnect).not.toHaveBeenCalled();
    });

    it("should send a conditional request again once the page is visible when the background disconnects while it is hidden", () => {
      expect.assertions(2);
      relay();
      setPageVisibility("hidden");
      backgroundPorts[0].emitDisconnect();
      expect(backgroundPorts).toHaveLength(1);
      setPageVisibility("visible");
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
    });

    it("should send a conditional request again on a new port when the page comes back from the back/forward cache", () => {
      expect.assertions(4);
      relay();
      setPageVisibility("hidden");
      document.visibilityState = "visible";
      showPageFromBackForwardCache();
      expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
      // The cached page is told late that its earlier port closed.
      backgroundPorts[0].emitDisconnect();
      setPageVisibility("visible");
      expect(backgroundPorts).toHaveLength(2);
      expect(backgroundPorts[1].disconnect).not.toHaveBeenCalled();
    });

    it("should send a conditional request again once the page is visible when it comes back hidden from the back/forward cache", () => {
      expect.assertions(2);
      relay();
      setPageVisibility("hidden");
      showPageFromBackForwardCache();
      expect(backgroundPorts).toHaveLength(1);
      setPageVisibility("visible");
      expect(backgroundPorts[1].postMessage).toHaveBeenCalledWith(defaultPasskeyRequestDto());
    });

    it("should not send a conditional request again after the background answered it", async () => {
      expect.assertions(2);
      const promise = relay();
      backgroundPorts[0].emitMessage(PASSKEY_STEP_ASIDE_ANSWER);
      backgroundPorts[0].emitDisconnect();
      setPageVisibility("hidden");
      setPageVisibility("visible");
      await expect(promise).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts).toHaveLength(1);
    });

    it("should step aside when the extension is gone as a conditional request is sent again", async () => {
      expect.assertions(1);
      const promise = relay();
      chrome.runtime.connect.mockImplementation(() => {
        throw new Error("Extension context invalidated.");
      });
      backgroundPorts[0].emitDisconnect();
      await expect(promise).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
    });

    it("should step aside when sending a conditional request again is one request too many for the last second", async () => {
      expect.assertions(2);
      for (let i = 0; i < 4; i++) {
        relay(defaultPasskeyRequestDto({ mediation: "optional" }));
      }
      const promise = relay();
      backgroundPorts[4].emitDisconnect();
      await expect(promise).resolves.toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      expect(backgroundPorts).toHaveLength(5);
    });

    it("should pause the keepalive of a conditional request while the page is hidden, and ping at once when it is visible again", () => {
      expect.assertions(3);
      relay();
      setPageVisibility("hidden");
      jest.advanceTimersByTime(100_000);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(1);
      setPageVisibility("visible");
      expect(backgroundPorts[0].postMessage).toHaveBeenLastCalledWith({ type: "keepalive" });
      jest.advanceTimersByTime(25_000);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(3);
    });

    it("should not ping for a conditional request made while the page is hidden until the page is visible", () => {
      expect.assertions(2);
      document.visibilityState = "hidden";
      relay();
      jest.advanceTimersByTime(100_000);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(1);
      setPageVisibility("visible");
      expect(backgroundPorts[0].postMessage).toHaveBeenLastCalledWith({ type: "keepalive" });
    });

    it("should stop watching the page visibility when the conditional request ends", async () => {
      expect.assertions(1);
      const cancelled = new AbortController();
      relay(defaultPasskeyRequestDto(), cancelled);
      cancelled.abort();
      setPageVisibility("hidden");
      setPageVisibility("visible");
      showPageFromBackForwardCache();
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledTimes(1);
    });
  });
});
