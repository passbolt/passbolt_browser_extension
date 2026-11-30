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
import PasskeyBridgeChannelContentScriptService from "./passkeyBridgeChannelContentScriptService";
import {
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
  PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
  PASSKEY_PROTOCOL_VERSION,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyChannelEnvelope from "../../../../common/passkey/passkeyChannelEnvelope";
import {
  defaultPasskeyChannelRequestData,
  flushPortMessages,
} from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgeChannelContentScriptService", () => {
  let channel, offeredPorts, handler;

  /**
   * Send a message on the patch's port, as the patch does, and let it arrive.
   * @param {MessagePort} patchPort The patch's port of an offered channel.
   * @param {string} messageId The message id.
   * @param {string} event The event.
   * @param {object} [fields] The other fields of the envelope.
   * @returns {Promise<void>}
   */
  const sendAsThePatch = async (patchPort, messageId, event, fields) => {
    patchPort.postMessage(PasskeyChannelEnvelope.build(messageId, event, fields));
    await flushPortMessages();
  };

  /**
   * Adopt an offered channel, as the patch does.
   * @param {MessagePort} patchPort The patch's port of the channel.
   * @param {number} version The protocol version the patch speaks.
   * @returns {Promise<void>}
   */
  const adoptAsThePatch = (patchPort, version = PASSKEY_PROTOCOL_VERSION) =>
    sendAsThePatch(patchPort, "0", PASSKEY_CHANNEL_EVENT.CHANNEL_READY, { data: { version } });

  /**
   * Collect what the bridge sends on the patch's port. The messages come through a real MessageChannel, so Node builds
   * them in its own realm: compare them with toEqual, as toStrictEqual also compares their prototype.
   * @param {MessagePort} patchPort The patch's port.
   * @returns {Array<object>}
   */
  const listenAsThePatch = (patchPort) => {
    const messages = [];
    patchPort.onmessage = (event) => messages.push(event.data);
    return messages;
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const pageWindow = new EventTarget();
    window.addEventListener = pageWindow.addEventListener.bind(pageWindow);
    window.dispatchEvent = pageWindow.dispatchEvent.bind(pageWindow);
    offeredPorts = [];
    window.addEventListener(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, (event) => offeredPorts.push(event.ports[0]));
    handler = jest.fn();
    channel = new PasskeyBridgeChannelContentScriptService();
    channel.on(PASSKEY_CHANNEL_EVENT.GET, handler);
  });

  afterEach(() => {
    for (const port of [...offeredPorts, ...channel.offeredPorts, channel.port]) {
      port?.close();
    }
    delete window.addEventListener;
    delete window.dispatchEvent;
    jest.useRealTimers();
  });

  describe("::open", () => {
    it("should offer the channel to the patch at once, in a channel-init window event carrying one port", () => {
      expect.assertions(2);
      channel.open();
      expect(offeredPorts).toHaveLength(1);
      expect(offeredPorts[0]).toBeInstanceOf(MessagePort);
    });

    it("should offer a new channel every 50 ms until the patch adopts one, at most 20 times", () => {
      expect.assertions(2);
      channel.open();
      jest.advanceTimersByTime(19 * 50);
      expect(offeredPorts).toHaveLength(20);
      jest.advanceTimersByTime(60_000);
      expect(offeredPorts).toHaveLength(20);
    });

    it("should stop offering once the patch adopts a channel, and close the other offered channels", async () => {
      expect.assertions(2);
      channel.open();
      jest.advanceTimersByTime(2 * 50);
      const closedPorts = [];
      for (const port of offeredPorts) {
        port.addEventListener("close", () => closedPorts.push(offeredPorts.indexOf(port)));
      }
      await adoptAsThePatch(offeredPorts[1]);
      jest.advanceTimersByTime(60_000);
      expect(offeredPorts).toHaveLength(3);
      expect(closedPorts.sort()).toStrictEqual([0, 2]);
    });

    it("should offer no other channel once the patch takes the offer, before it says it is ready", () => {
      expect.assertions(1);
      window.addEventListener(PASSKEY_CHANNEL_EVENT.CHANNEL_INIT, (event) => event.preventDefault());
      channel.open();
      jest.advanceTimersByTime(60_000);
      expect(offeredPorts).toHaveLength(1);
    });

    it("should tell a patch that speaks another protocol version that the channel is unavailable", async () => {
      expect.assertions(2);
      channel.open();
      await adoptAsThePatch(offeredPorts[0], PASSKEY_PROTOCOL_VERSION + 1);
      const messages = listenAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      expect(handler).not.toHaveBeenCalled();
      expect(messages).toEqual([
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.RECEIVED),
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_UNAVAILABLE_ANSWER),
      ]);
    });
  });

  describe("::on", () => {
    it("should tell the patch it received a request, then hand the request to the handler of its event", async () => {
      expect.assertions(2);
      channel.open();
      await adoptAsThePatch(offeredPorts[0]);
      const messages = listenAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      expect(messages).toEqual([PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.RECEIVED)]);
      expect(handler).toHaveBeenCalledWith("1", defaultPasskeyChannelRequestData(), expect.any(AbortSignal));
    });

    it.each([
      ["before the patch adopted the channel", async () => {}, PASSKEY_CHANNEL_EVENT.GET],
      ["of an event without handler", adoptAsThePatch, PASSKEY_CHANNEL_EVENT.CREATE],
    ])("should drop the requests %s", async (_, setUp, event) => {
      expect.assertions(2);
      channel.open();
      await setUp(offeredPorts[0]);
      const messages = listenAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", event, { data: defaultPasskeyChannelRequestData() });
      expect(handler).not.toHaveBeenCalled();
      expect(messages).toHaveLength(0);
    });

    it("should drop the messages that are not well formed envelopes", async () => {
      expect.assertions(2);
      channel.open();
      await adoptAsThePatch(offeredPorts[0]);
      const messages = listenAsThePatch(offeredPorts[0]);
      offeredPorts[0].postMessage({ type: "passbolt.passkey.request", requestType: "get" });
      await flushPortMessages();
      expect(handler).not.toHaveBeenCalled();
      expect(messages).toHaveLength(0);
    });

    it("should abort the signal of a request when the patch cancels it, and only that request", async () => {
      expect.assertions(2);
      channel.open();
      await adoptAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      await sendAsThePatch(offeredPorts[0], "2", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.CANCEL);
      const [[, , cancelledSignal], [, , otherSignal]] = handler.mock.calls;
      expect(cancelledSignal.aborted).toBe(true);
      expect(otherSignal.aborted).toBe(false);
    });

    it("should drop a request that reuses the id of a pending request, which keeps its cancel", async () => {
      expect.assertions(3);
      channel.open();
      await adoptAsThePatch(offeredPorts[0]);
      const messages = listenAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.CANCEL);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(messages).toEqual([PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.RECEIVED)]);
      expect(handler.mock.calls[0][2].aborted).toBe(true);
    });
  });

  describe("::notifyTaken, ::postAnswer and ::stepAside", () => {
    let messages;

    beforeEach(async () => {
      channel.open();
      await adoptAsThePatch(offeredPorts[0]);
      messages = listenAsThePatch(offeredPorts[0]);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.GET, {
        data: defaultPasskeyChannelRequestData(),
      });
      // Only what comes after the acknowledgement.
      messages.splice(0);
    });

    it("should tell the patch that passbolt took the request, then give it the answer", async () => {
      expect.assertions(1);
      const answer = { success: true, error: null, data: { credential: { id: "AAEC" } } };
      channel.notifyTaken("1");
      channel.postAnswer("1", answer);
      await flushPortMessages();
      expect(messages).toEqual([
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.TAKEN),
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.ANSWER, answer),
      ]);
    });

    it("should tell the patch to let the browser handle the request", async () => {
      expect.assertions(1);
      channel.stepAside("1");
      await flushPortMessages();
      expect(messages).toEqual([
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER),
      ]);
    });

    it("should give nothing when there is no answer to give, and forget the request's cancel", async () => {
      expect.assertions(2);
      channel.postAnswer("1", null);
      await sendAsThePatch(offeredPorts[0], "1", PASSKEY_CHANNEL_EVENT.CANCEL);
      const [[, , signal]] = handler.mock.calls;
      expect(messages).toHaveLength(0);
      expect(signal.aborted).toBe(false);
    });
  });
});
