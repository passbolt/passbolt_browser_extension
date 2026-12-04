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
import {
  defaultPasskeyRequestDto,
  flushPortMessages,
  mockRuntimePort,
} from "../../../../common/passkey/passkeyBridgeProtocol.test.data";
import { defaultRequest } from "./passkeyPageChannelService.test.data";

/*
 * The contract between the two ends of the channel: the patch's PasskeyPageChannelService and the bridge, from its
 * events to its runtime port, over a real MessageChannel. Only the background is mocked.
 */
describe("The passkey channel between the patch and the bridge", () => {
  let patchChannel, backgroundPorts;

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
   * The answer of the background with a credential.
   * @returns {{success: boolean, result: object}}
   */
  const credentialAnswer = () => ({ success: true, result: { action: "answer", credential: { id: "AAEC" } } });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const pageWindow = new EventTarget();
    window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
    window.removeEventListener = pageWindow.removeEventListener.bind(pageWindow);
    window.dispatchEvent = pageWindow.dispatchEvent.bind(pageWindow);
    global.document = Object.assign(new EventTarget(), { visibilityState: "visible", hasFocus: jest.fn(() => true) });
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
    const bridgeChannels = PasskeyBridgeChannelContentScriptService.prototype.open.mock.contexts;
    const bridgePorts = bridgeChannels.flatMap((bridgeChannel) => [bridgeChannel.port, ...bridgeChannel.offeredPorts]);
    for (const port of [patchChannel?.port, ...bridgePorts]) {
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
      const request = defaultRequest();
      const result = patchChannel.request(request, { answerTimeout: 300000 });
      await flushPortMessages();
      // The bytes reach the background in the JSON form the bridge gives them.
      const { publicKey } = PasskeyRequestSerializer.copy(request);
      expect(backgroundPorts[0].postMessage).toHaveBeenCalledWith(
        defaultPasskeyRequestDto({ mediation: undefined, publicKey }),
      );

      await backgroundPorts[0].emitMessage(PASSKEY_TAKEN_ANSWER);
      await backgroundPorts[0].emitMessage(credentialAnswer());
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
    const result = patchChannel.request(defaultRequest(), { answerTimeout: 300000 });
    await flushPortMessages();
    await backgroundPorts[0].emitMessage(answer);
    await expect(result).resolves.toMatchObject({ outcome, errorName });
  });

  it("should carry the page's cancel to the background", async () => {
    expect.assertions(2);
    installPatch();
    installBridge();
    const controller = new AbortController();
    const result = patchChannel.request(defaultRequest(), { signal: controller.signal, answerTimeout: 300000 });
    await flushPortMessages();
    controller.abort();
    await expect(result).rejects.toBe(controller.signal.reason);
    await flushPortMessages();
    expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it("should let the browser answer the page's pending request when the page makes a new one", async () => {
    expect.assertions(3);
    installPatch();
    installBridge();
    const first = patchChannel.request(defaultRequest({ mediation: "conditional" }));
    await flushPortMessages();
    const second = patchChannel.request(defaultRequest(), { answerTimeout: 300000 });
    await flushPortMessages();
    await expect(first).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    expect(backgroundPorts[0].disconnect).toHaveBeenCalledTimes(1);
    await backgroundPorts[1].emitMessage(credentialAnswer());
    await expect(second).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED });
  });

  it("should let the browser answer the page while no bridge offers a channel, and passbolt once a bridge does", async () => {
    expect.assertions(3);
    installPatch();
    const result = patchChannel.request(defaultRequest());
    jest.advanceTimersByTime(1000);
    await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    // The bridge comes late, or is injected again after an extension update.
    installBridge();
    const served = patchChannel.request(defaultRequest(), { answerTimeout: 300000 });
    await flushPortMessages();
    expect(backgroundPorts).toHaveLength(1);
    await backgroundPorts[0].emitMessage(credentialAnswer());
    await expect(served).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED });
  });

  it("should let the browser answer the page, without asking the bridge again, once the bridge's extension context is gone", async () => {
    expect.assertions(3);
    installPatch();
    installBridge();
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "isAlive").mockReturnValue(false);
    jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "postAnswer");
    const result = patchChannel.request(defaultRequest());
    await flushPortMessages();
    await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    await expect(patchChannel.request(defaultRequest())).resolves.toMatchObject({
      outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
    });
    // Only the first request reached the bridge.
    expect(PasskeyBridgeChannelContentScriptService.prototype.postAnswer).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["before the page's next call", async () => {}],
    [
      "after the bridge left behind told the patch its channel is unavailable",
      () => patchChannel.request(defaultRequest()),
    ],
  ])(
    "should serve the patch already in the page with the bridge injected after an extension update, %s",
    async (_, callBeforeInjection) => {
      expect.assertions(2);
      jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "postAnswer");
      installPatch();
      installBridge();
      // The extension is updated: its bridge is left behind, and the patch of the page stays in charge.
      jest.spyOn(PasskeyBridgeLivenessContentScriptService, "isAlive").mockReturnValue(false);
      await callBeforeInjection();
      installBridge();
      PasskeyBridgeLivenessContentScriptService.isAlive.mockReturnValue(true);
      const result = patchChannel.request(defaultRequest(), { answerTimeout: 300000 });
      await flushPortMessages();
      await backgroundPorts[0].emitMessage(credentialAnswer());
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED });
      const [, injectedBridge] = PasskeyBridgeChannelContentScriptService.prototype.open.mock.contexts;
      expect(PasskeyBridgeChannelContentScriptService.prototype.postAnswer.mock.contexts.at(-1)).toBe(injectedBridge);
    },
  );
});
