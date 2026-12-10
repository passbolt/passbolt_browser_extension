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
import {
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
  PASSKEY_PROTOCOL_VERSION,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyChannelEnvelope from "../../../../common/passkey/passkeyChannelEnvelope";
import { flushPortMessages } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";
import PasskeyPageChannelService, { PASSKEY_PAGE_REQUEST_OUTCOME } from "./passkeyPageChannelService";
import { defaultAuthenticationResponseJson } from "./passkeyPagePatchService.test.data";
import { defaultRequest, offerChannelAsTheBridge } from "./passkeyPageChannelService.test.data";

describe("PasskeyPageChannelService", () => {
  let service, bridgePorts;

  /**
   * Offer a channel and let the patch adopt it.
   * @returns {Promise<{port: MessagePort, messages: Array<object>, isTaken: boolean}>}
   */
  const openChannel = async () => {
    const bridge = offerChannelAsTheBridge();
    bridgePorts.push(bridge.port);
    await flushPortMessages();
    return bridge;
  };

  /**
   * The message id of the last request the patch sent on the channel.
   * @param {{messages: Array<object>}} bridge The bridge's end of the channel.
   * @returns {string}
   */
  const lastMessageId = (bridge) => bridge.messages.at(-1).messageId;

  /**
   * Send a message about the last request, as the bridge does.
   * @param {{port: MessagePort, messages: Array<object>}} bridge The bridge's end of the channel.
   * @param {string} event The event.
   * @param {object} [fields] The other fields of the envelope.
   */
  const sendAsTheBridge = (bridge, event, fields) =>
    bridge.port.postMessage(PasskeyChannelEnvelope.build(lastMessageId(bridge), event, fields));

  /**
   * Whether the promise is still pending once the event loop went round.
   * @param {Promise} promise The promise.
   * @returns {Promise<boolean>}
   */
  const isPending = (promise) =>
    Promise.race([promise.then(() => false), new Promise((resolve) => setImmediate(() => resolve(true)))]);

  /**
   * How a request ends when passbolt lets the browser handle it before taking it.
   * @returns {object}
   */
  const steppedAsideBeforeTaken = () => ({
    outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
    credential: null,
    errorName: null,
    taken: false,
    answerDeadline: null,
  });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const pageWindow = new EventTarget();
    window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
    window.dispatchEvent = pageWindow.dispatchEvent.bind(pageWindow);
    bridgePorts = [];
    service = new PasskeyPageChannelService();
    service.listenForChannel();
  });

  afterEach(() => {
    for (const port of bridgePorts) {
      port.close();
    }
    delete window.addEventListener;
    delete window.dispatchEvent;
    jest.useRealTimers();
  });

  describe("::listenForChannel", () => {
    it("should adopt the channel the bridge offers, take the offer, and tell the bridge it is ready with its protocol version", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      expect(bridge.isTaken).toBe(true);
      expect(bridge.messages).toEqual([
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.CHANNEL_READY, {
          data: { version: PASSKEY_PROTOCOL_VERSION },
        }),
      ]);
    });

    it("should adopt a newer channel for the next requests, and keep a pending request on its own", async () => {
      expect.assertions(3);
      const bridge = await openChannel();
      const pending = service.request(defaultRequest(), { answerTimeout: 240000 });
      await flushPortMessages();
      const pendingId = lastMessageId(bridge);
      // A bridge injected again, after an extension update or reload, offers a new channel.
      const newer = await openChannel();
      service.request(defaultRequest());
      await flushPortMessages();
      expect(newer.messages.map(({ event }) => event)).toStrictEqual([
        PASSKEY_CHANNEL_EVENT.CHANNEL_READY,
        PASSKEY_CHANNEL_EVENT.GET,
      ]);
      // An answer about the pending request on another channel is dropped.
      newer.port.postMessage(
        PasskeyChannelEnvelope.build(pendingId, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER),
      );
      await expect(isPending(pending)).resolves.toBe(true);
      bridge.port.postMessage(
        PasskeyChannelEnvelope.build(pendingId, PASSKEY_CHANNEL_EVENT.ANSWER, {
          data: { credential: defaultAuthenticationResponseJson() },
        }),
      );
      await expect(pending).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED });
    });

    it("should cancel a pending request on its own channel once a newer one is adopted", async () => {
      expect.assertions(3);
      const bridge = await openChannel();
      const pending = service.request(defaultRequest());
      await flushPortMessages();
      const pendingId = lastMessageId(bridge);
      const newer = await openChannel();
      jest.advanceTimersByTime(500);
      await flushPortMessages();
      await expect(pending).resolves.toStrictEqual(steppedAsideBeforeTaken());
      expect(bridge.messages.at(-1)).toEqual(PasskeyChannelEnvelope.build(pendingId, PASSKEY_CHANNEL_EVENT.CANCEL));
      expect(newer.messages.map(({ event }) => event)).toStrictEqual([PASSKEY_CHANNEL_EVENT.CHANNEL_READY]);
    });

    it("should not adopt an offer without a MessagePort", async () => {
      expect.assertions(1);
      window.dispatchEvent(new MessageEvent(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT));
      const bridge = await openChannel();
      expect(bridge.messages.at(-1).event).toBe(PASSKEY_CHANNEL_EVENT.CHANNEL_READY);
    });
  });

  describe("::request", () => {
    it("should hold a request until the bridge offers the channel", async () => {
      expect.assertions(1);
      service.request(defaultRequest());
      await flushPortMessages();
      const bridge = await openChannel();
      expect(bridge.messages.at(-1).event).toBe(PASSKEY_CHANNEL_EVENT.GET);
    });

    it("should step aside for the held requests and the next ones when no channel comes in time, until a bridge offers one", async () => {
      expect.assertions(4);
      const result = service.request(defaultRequest());
      jest.advanceTimersByTime(999);
      await expect(isPending(result)).resolves.toBe(true);
      jest.advanceTimersByTime(1);
      await expect(result).resolves.toStrictEqual(steppedAsideBeforeTaken());
      await expect(service.request(defaultRequest())).resolves.toStrictEqual(steppedAsideBeforeTaken());
      const bridge = await openChannel();
      service.request(defaultRequest());
      await flushPortMessages();
      expect(bridge.messages.at(-1).event).toBe(PASSKEY_CHANNEL_EVENT.GET);
    });

    it("should tell pending requests apart by their message id, whatever the order of the bridge's messages", async () => {
      expect.assertions(3);
      const bridge = await openChannel();
      const first = service.request(defaultRequest(), { answerTimeout: 240000 });
      await flushPortMessages();
      const firstId = lastMessageId(bridge);
      const second = service.request(defaultRequest(), { answerTimeout: 240000 });
      await flushPortMessages();
      const secondId = lastMessageId(bridge);
      const sendAbout = (messageId, event, fields) =>
        bridge.port.postMessage(PasskeyChannelEnvelope.build(messageId, event, fields));
      sendAbout(firstId, PASSKEY_CHANNEL_EVENT.RECEIVED);
      sendAbout(secondId, PASSKEY_CHANNEL_EVENT.RECEIVED);
      sendAbout(secondId, PASSKEY_CHANNEL_EVENT.TAKEN);
      sendAbout(secondId, PASSKEY_CHANNEL_EVENT.ANSWER, { data: { credential: defaultAuthenticationResponseJson() } });
      await expect(second).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, taken: true });
      await expect(isPending(first)).resolves.toBe(true);
      sendAbout(firstId, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      // The second request's progress left the first one alone.
      await expect(first).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, taken: false });
    });

    it.each([
      ["create", PASSKEY_CHANNEL_EVENT.CREATE],
      ["get", PASSKEY_CHANNEL_EVENT.GET],
    ])("should send a %s request to the bridge in an envelope of its event", async (requestType, event) => {
      expect.assertions(1);
      const bridge = await openChannel();
      const request = defaultRequest({ requestType, mediation: "required" });
      service.request(request);
      await flushPortMessages();
      expect(bridge.messages.at(-1)).toEqual(
        PasskeyChannelEnvelope.build("2", event, {
          data: { requestType, mediation: "required", publicKey: request.publicKey },
        }),
      );
    });

    it("should resolve with the credential passbolt answered, whether it showed the request, and the answer deadline", async () => {
      expect.assertions(1);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { answerTimeout: 240000 });
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.TAKEN);
      await flushPortMessages();
      const answerDeadline = Date.now() + 240000;
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, {
        data: { credential: defaultAuthenticationResponseJson() },
      });
      await expect(result).resolves.toStrictEqual({
        outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED,
        credential: defaultAuthenticationResponseJson(),
        errorName: null,
        taken: true,
        answerDeadline: answerDeadline,
      });
    });

    it.each([
      ["with the name of passbolt's error", { name: "InvalidStateError" }, "InvalidStateError"],
      ["without a name when passbolt's error has none", null, null],
    ])("should resolve as failed %s", async (_, error, expectedName) => {
      expect.assertions(2);
      const bridge = await openChannel();
      const result = service.request(defaultRequest());
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, { success: false, error });
      const answer = await result;
      expect(answer.outcome).toBe(PASSKEY_PAGE_REQUEST_OUTCOME.FAILED);
      expect(answer.errorName).toBe(expectedName);
    });

    it.each([
      ["passbolt steps aside", PASSKEY_CHANNEL_STEP_ASIDE_ANSWER],
      ["the answer is a success without a credential", { success: true, data: {} }],
    ])("should resolve as stepped aside when %s", async (_, answer) => {
      expect.assertions(1);
      const bridge = await openChannel();
      const result = service.request(defaultRequest());
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, answer);
      await expect(result).resolves.toStrictEqual(steppedAsideBeforeTaken());
    });

    it("should step aside for this request and the next ones when the bridge says the channel is unavailable, until a bridge offers a new one", async () => {
      expect.assertions(4);
      const bridge = await openChannel();
      const result = service.request(defaultRequest());
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_UNAVAILABLE_ANSWER);
      await expect(result).resolves.toStrictEqual(steppedAsideBeforeTaken());
      const messagesBefore = bridge.messages.length;
      await expect(service.request(defaultRequest())).resolves.toStrictEqual(steppedAsideBeforeTaken());
      expect(bridge.messages).toHaveLength(messagesBefore);
      const newer = await openChannel();
      service.request(defaultRequest());
      await flushPortMessages();
      expect(newer.messages.at(-1).event).toBe(PASSKEY_CHANNEL_EVENT.GET);
    });

    it("should not step aside for the next requests when the bridge of a replaced channel says it is unavailable", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      const result = service.request(defaultRequest());
      await flushPortMessages();
      const newer = await openChannel();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_UNAVAILABLE_ANSWER);
      await expect(result).resolves.toStrictEqual(steppedAsideBeforeTaken());
      service.request(defaultRequest());
      await flushPortMessages();
      expect(newer.messages.at(-1).event).toBe(PASSKEY_CHANNEL_EVENT.GET);
    });

    it("should step aside and cancel when the bridge does not say it received the request", async () => {
      expect.assertions(3);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      await flushPortMessages();
      const messageId = lastMessageId(bridge);
      jest.advanceTimersByTime(499);
      await expect(isPending(result)).resolves.toBe(true);
      jest.advanceTimersByTime(1);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
      await flushPortMessages();
      expect(bridge.messages.at(-1)).toEqual(PasskeyChannelEnvelope.build(messageId, PASSKEY_CHANNEL_EVENT.CANCEL));
    });

    it("should still take the acknowledgement that comes in the last slice of the wait", async () => {
      expect.assertions(1);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      await flushPortMessages();
      jest.advanceTimersByTime(450);
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
      await flushPortMessages();
      jest.advanceTimersByTime(300000 - 1);
      await expect(isPending(result)).resolves.toBe(true);
    });

    it.each([
      ["before", false],
      ["after", true],
    ])(
      "should time out and cancel when no answer comes in time, %s passbolt showed the request",
      async (_, isTaken) => {
        expect.assertions(4);
        const bridge = await openChannel();
        const result = service.request(defaultRequest(), { answerTimeout: 240000 });
        await flushPortMessages();
        const messageId = lastMessageId(bridge);
        sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
        if (isTaken) {
          sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.TAKEN);
        }
        await flushPortMessages();
        jest.advanceTimersByTime(240000 - 1);
        await expect(isPending(result)).resolves.toBe(true);
        jest.advanceTimersByTime(1);
        const answer = await result;
        expect(answer.outcome).toBe(PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT);
        expect(answer.taken).toBe(isTaken);
        await flushPortMessages();
        expect(bridge.messages.at(-1)).toEqual(PasskeyChannelEnvelope.build(messageId, PASSKEY_CHANNEL_EVENT.CANCEL));
      },
    );

    it("should wait for the answer without a limit when it is given none", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      const result = service.request(defaultRequest({ mediation: "conditional" }));
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
      await flushPortMessages();
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
      await expect(isPending(result)).resolves.toBe(true);
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ answerDeadline: null });
    });

    it("should leave no timer behind when the bridge received the request then stepped aside", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should drop the messages that are not envelopes, or not about a pending request", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
      bridge.port.postMessage({ success: true, result: { action: "answer", credential: {} } });
      bridge.port.postMessage(
        PasskeyChannelEnvelope.build("99", PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER),
      );
      await flushPortMessages();
      await expect(isPending(result)).resolves.toBe(true);
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    });

    it.each([
      ["the request cannot be cloned", () => ({ request: defaultRequest({ publicKey: { challenge: () => {} } }) })],
      ["the signal is not an AbortSignal", () => ({ request: defaultRequest(), signal: {} })],
    ])("should step aside when %s", async (_, setUp) => {
      expect.assertions(1);
      await openChannel();
      const { request, signal } = setUp();
      await expect(service.request(request, { signal })).resolves.toStrictEqual(steppedAsideBeforeTaken());
    });

    it("should step aside even when the signal cannot remove its abort listener", async () => {
      expect.assertions(1);
      const bridge = await openChannel();
      const result = service.request(defaultRequest(), { signal: { addEventListener: jest.fn() } });
      await flushPortMessages();
      sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    });

    it("should reject with the abort reason, without sending, when the signal is already aborted", async () => {
      expect.assertions(2);
      const bridge = await openChannel();
      const controller = new AbortController();
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      const result = service.request(defaultRequest(), { signal: controller.signal });
      await expect(result).rejects.toBe(controller.signal.reason);
      expect(bridge.messages.map(({ event }) => event)).toStrictEqual([PASSKEY_CHANNEL_EVENT.CHANNEL_READY]);
    });

    it("should reject with the abort reason, without sending, when the page aborts while the request is held", async () => {
      expect.assertions(2);
      const controller = new AbortController();
      const result = service.request(defaultRequest(), { signal: controller.signal });
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      const rejection = expect(result).rejects.toBe(controller.signal.reason);
      const bridge = await openChannel();
      await rejection;
      expect(bridge.messages.map(({ event }) => event)).toStrictEqual([PASSKEY_CHANNEL_EVENT.CHANNEL_READY]);
    });

    it.each([
      ["before", false],
      ["after", true],
    ])(
      "should reject with the abort reason and cancel when the page aborts %s the bridge received it",
      async (_, isReceived) => {
        expect.assertions(2);
        const bridge = await openChannel();
        const controller = new AbortController();
        const result = service.request(defaultRequest(), { signal: controller.signal, answerTimeout: 300000 });
        await flushPortMessages();
        const messageId = lastMessageId(bridge);
        if (isReceived) {
          sendAsTheBridge(bridge, PASSKEY_CHANNEL_EVENT.RECEIVED);
          await flushPortMessages();
        }
        controller.abort();
        await expect(result).rejects.toBe(controller.signal.reason);
        await flushPortMessages();
        expect(bridge.messages.at(-1)).toEqual(PasskeyChannelEnvelope.build(messageId, PASSKEY_CHANNEL_EVENT.CANCEL));
      },
    );
  });
});
