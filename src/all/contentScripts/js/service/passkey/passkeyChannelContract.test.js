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
import PasskeyPageChannelService, { PASSKEY_PAGE_REQUEST_OUTCOME } from "./passkeyPageChannelService";
import PasskeyBridgeChannelContentScriptService from "./passkeyBridgeChannelContentScriptService";
import PasskeyBridgeContentScriptService from "./passkeyBridgeContentScriptService";
import PasskeyBridgeLivenessContentScriptService from "./passkeyBridgeLivenessContentScriptService";
import PasskeyBridgeRateLimitContentScriptService from "./passkeyBridgeRateLimitContentScriptService";
import PasskeyRequestSerializer from "./passkeyRequestSerializer";
import { PasskeyBridgeEvents } from "../../event/passkeyBridgeEvents";
import {
  PASSKEY_BRIDGE_GUARD_KEY,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto, mockRuntimePort } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";
import { defaultPasskeyGetOptions } from "./passkeyPagePatchService.test.data";

/*
 * The contract between the two ends of the channel: the patch's PasskeyPageChannelService and the bridge, from its
 * events to its runtime port, over a real MessageChannel. Only the background is mocked.
 */
describe("The passkey channel between the patch and the bridge", () => {
  let patchChannel, backgroundPorts;

  /**
   * Let the messages already posted on the ports arrive, and what they settle run.
   * @returns {Promise<void>}
   */
  const flushPortMessages = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  /**
   * Start the patch's end of the channel, as the patch does at install.
   */
  const installPatch = () => {
    patchChannel = new PasskeyPageChannelService();
    patchChannel.listenForChannel();
  };

  /**
   * Start the bridge, as its content script does.
   */
  const installBridge = () => PasskeyBridgeEvents.listen();

  /**
   * A modal sign-in request, as the ceremony service sends it.
   * @returns {object}
   */
  const signInRequest = () => ({
    requestType: "get",
    mediation: undefined,
    publicKey: defaultPasskeyGetOptions().publicKey,
  });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const pageWindow = new EventTarget();
    window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
    window.removeEventListener = pageWindow.removeEventListener.bind(pageWindow);
    window.dispatchEvent = pageWindow.dispatchEvent.bind(pageWindow);
    global.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
    delete globalThis[Symbol.for(PASSKEY_BRIDGE_GUARD_KEY)];
    PasskeyBridgeContentScriptService.pendingRelay = null;
    PasskeyBridgeContentScriptService.rateLimitService = new PasskeyBridgeRateLimitContentScriptService();
    jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "open");
    backgroundPorts = [];
    jest.spyOn(chrome.runtime, "connect").mockImplementation(() => {
      const backgroundPort = mockRuntimePort();
      backgroundPorts.push(backgroundPort);
      return backgroundPort;
    });
  });

  afterEach(() => {
    const bridgeChannel = PasskeyBridgeChannelContentScriptService.prototype.open.mock.contexts[0];
    for (const port of [patchChannel?.port, bridgeChannel?.port, ...(bridgeChannel?.offeredPorts ?? [])]) {
      port?.close();
    }
    delete globalThis[Symbol.for(PASSKEY_BRIDGE_GUARD_KEY)];
    delete window.addEventListener;
    delete window.removeEventListener;
    delete window.dispatchEvent;
    delete global.document;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([
    [
      "the patch",
      () => {
        installPatch();
        installBridge();
      },
    ],
    [
      "the bridge",
      () => {
        installBridge();
        installPatch();
        // The bridge's first offer came before the patch listened: the next one reaches it.
        jest.advanceTimersByTime(50);
      },
    ],
  ])(
    "should carry a request to the background and passbolt's credential back to the page, when %s runs first",
    async (_, install) => {
      expect.assertions(2);
      install();
      const request = signInRequest();
      const result = patchChannel.request(request, { answerTimeout: 300000 });
      await flushPortMessages();
      // The bytes reach the background in the JSON form the bridge gives them.
      const { publicKey } = PasskeyRequestSerializer.copy(request);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(
        defaultPasskeyRequestDto({ mediation: undefined, publicKey }),
      );

      await backgroundPorts[0].emitMessage(PASSKEY_TAKEN_ANSWER);
      await backgroundPorts[0].emitMessage({ success: true, result: { action: "answer", credential: { id: "AAEC" } } });
      await expect(result).resolves.toMatchObject({
        outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED,
        credential: { id: "AAEC" },
        taken: true,
      });
    },
  );

  it.each([
    ["steps aside", PASSKEY_STEP_ASIDE_ANSWER, PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, null],
    [
      "refuses the request",
      { success: false, result: { name: "InvalidStateError" } },
      PASSKEY_PAGE_REQUEST_OUTCOME.FAILED,
      "InvalidStateError",
    ],
  ])("should give the page passbolt's answer when passbolt %s", async (_, answer, outcome, errorName) => {
    expect.assertions(1);
    installPatch();
    installBridge();
    const result = patchChannel.request(signInRequest(), { answerTimeout: 300000 });
    await flushPortMessages();
    await backgroundPorts[0].emitMessage(answer);
    await expect(result).resolves.toMatchObject({ outcome, errorName });
  });

  it("should carry the page's cancel to the background", async () => {
    expect.assertions(2);
    installPatch();
    installBridge();
    const controller = new AbortController();
    const result = patchChannel.request(signInRequest(), { signal: controller.signal, answerTimeout: 300000 });
    await flushPortMessages();
    controller.abort();
    await expect(result).rejects.toBe(controller.signal.reason);
    await flushPortMessages();
    expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it("should let the browser answer the page, for the page's life, when no bridge offers a channel", async () => {
    expect.assertions(2);
    installPatch();
    const result = patchChannel.request(signInRequest());
    jest.advanceTimersByTime(1000);
    await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    installBridge();
    await expect(patchChannel.request(signInRequest())).resolves.toMatchObject({
      outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
    });
  });

  it("should let the browser answer the page, for the page's life, once the bridge's extension context is gone", async () => {
    expect.assertions(3);
    installPatch();
    installBridge();
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "isAlive").mockReturnValue(false);
    const result = patchChannel.request(signInRequest());
    await flushPortMessages();
    await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    await expect(patchChannel.request(signInRequest())).resolves.toMatchObject({
      outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
    });
    expect(backgroundPorts).toHaveLength(0);
  });
});
