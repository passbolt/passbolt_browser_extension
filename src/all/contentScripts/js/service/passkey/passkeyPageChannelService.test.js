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
  PASSKEY_CANCEL_TYPE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyPageChannelService, { PASSKEY_PAGE_REQUEST_OUTCOME } from "./passkeyPageChannelService";
import { defaultPasskeyGetOptions, defaultRegistrationResponseJson } from "./passkeyPagePatchService.test.data";

describe("PasskeyPageChannelService", () => {
  let service, bridgePorts;

  /**
   * Answer the last request the service posted, as the bridge would.
   * @param {object} answer The answer to send.
   */
  const answerAsTheBridge = (answer) => bridgePorts[bridgePorts.length - 1].postMessage(answer);

  /**
   * The next message the service posts on the last bridge port. It comes through a real MessageChannel, so Node builds
   * it in its own realm: compare it with toEqual, as toStrictEqual also compares its prototype.
   * @returns {Promise<object>}
   */
  const nextMessageFromThePage = () =>
    new Promise((resolve) => {
      bridgePorts[bridgePorts.length - 1].onmessage = (event) => resolve(event.data);
    });

  /**
   * Let the messages already posted on the ports reach the service. Node delivers them on the event loop, not on a
   * timer.
   * @returns {Promise<void>}
   */
  const flushPortMessages = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  /**
   * Whether the promise is still pending once the event loop went round.
   * @param {Promise} promise The promise.
   * @returns {Promise<boolean>}
   */
  const isPending = (promise) =>
    Promise.race([promise.then(() => false), new Promise((resolve) => setImmediate(() => resolve(true)))]);

  /**
   * A request as the ceremony service sends it.
   * @param {object} [data] Fields to override.
   * @returns {object}
   */
  const defaultRequest = (data = {}) => ({
    requestType: "get",
    mediation: undefined,
    publicKey: defaultPasskeyGetOptions().publicKey,
    ...data,
  });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    bridgePorts = [];
    window.location.origin = "https://localhost";
    window.postMessage = jest.fn((message, targetOrigin, transfer) => bridgePorts.push(transfer[0]));
    service = new PasskeyPageChannelService();
  });

  afterEach(() => {
    for (const bridgePort of bridgePorts) {
      bridgePort.close();
    }
    delete window.postMessage;
    delete window.location.origin;
    jest.useRealTimers();
  });

  describe("::request", () => {
    it("should post the request to the bridge on its own window, with a port to answer on", () => {
      expect.assertions(3);
      const request = defaultRequest({ mediation: "conditional" });
      service.request(request);
      const [message, targetOrigin, transfer] = window.postMessage.mock.calls[0];
      expect(message).toStrictEqual({
        type: PASSKEY_REQUEST_TYPE,
        version: PASSKEY_PROTOCOL_VERSION,
        requestType: "get",
        mediation: "conditional",
        publicKey: request.publicKey,
      });
      expect(targetOrigin).toBe("https://localhost");
      expect(transfer).toHaveLength(1);
    });

    it("should resolve with the credential passbolt answered, whether it showed the request, and the answer deadline", async () => {
      expect.assertions(1);
      const result = service.request(defaultRequest(), { answerTimeout: 240000 });
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_TAKEN_ANSWER);
      await flushPortMessages();
      const answerDeadline = Date.now() + 240000;
      answerAsTheBridge({ success: true, result: { action: "answer", credential: defaultRegistrationResponseJson() } });
      await expect(result).resolves.toStrictEqual({
        outcome: PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED,
        credential: defaultRegistrationResponseJson(),
        errorName: null,
        taken: true,
        answerDeadline: answerDeadline,
      });
    });

    it.each([
      ["with the name of passbolt's error", { name: "InvalidStateError" }, "InvalidStateError"],
      ["without a name when passbolt's error has none", {}, null],
    ])("should resolve as failed %s", async (_, result, expectedName) => {
      expect.assertions(2);
      const request = service.request(defaultRequest());
      answerAsTheBridge({ success: false, result });
      const answer = await request;
      expect(answer.outcome).toBe(PASSKEY_PAGE_REQUEST_OUTCOME.FAILED);
      expect(answer.errorName).toBe(expectedName);
    });

    it.each([
      ["passbolt steps aside", PASSKEY_STEP_ASIDE_ANSWER],
      ["the answer is not one it knows", { success: true, result: { action: "unknown" } }],
    ])("should resolve as stepped aside when %s", async (_, answer) => {
      expect.assertions(1);
      const result = service.request(defaultRequest());
      answerAsTheBridge(answer);
      await expect(result).resolves.toStrictEqual({
        outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
        credential: null,
        errorName: null,
        taken: false,
        answerDeadline: null,
      });
    });

    it("should step aside and cancel when the bridge does not say it received the request", async () => {
      expect.assertions(3);
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      const messageFromThePage = nextMessageFromThePage();
      jest.advanceTimersByTime(499);
      await expect(isPending(result)).resolves.toBe(true);
      jest.advanceTimersByTime(1);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
      await expect(messageFromThePage).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
    });

    it("should still take the acknowledgement that comes in the last slice of the wait", async () => {
      expect.assertions(1);
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      jest.advanceTimersByTime(450);
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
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
        const result = service.request(defaultRequest(), { answerTimeout: 240000 });
        const messageFromThePage = nextMessageFromThePage();
        answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
        if (isTaken) {
          answerAsTheBridge(PASSKEY_TAKEN_ANSWER);
        }
        await flushPortMessages();
        jest.advanceTimersByTime(240000 - 1);
        await expect(isPending(result)).resolves.toBe(true);
        jest.advanceTimersByTime(1);
        const answer = await result;
        expect(answer.outcome).toBe(PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT);
        expect(answer.taken).toBe(isTaken);
        await expect(messageFromThePage).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
      },
    );

    it("should wait for the answer without a limit when it is given none", async () => {
      expect.assertions(2);
      const result = service.request(defaultRequest({ mediation: "conditional" }));
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      await flushPortMessages();
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
      await expect(isPending(result)).resolves.toBe(true);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ answerDeadline: null });
    });

    it("should leave no timer behind when the bridge received the request then stepped aside", async () => {
      expect.assertions(2);
      const result = service.request(defaultRequest(), { answerTimeout: 300000 });
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should close its port once the request ended", async () => {
      expect.assertions(1);
      service.request(defaultRequest());
      const closed = new Promise((resolve) => bridgePorts[0].addEventListener("close", () => resolve(true)));
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(closed).resolves.toBe(true);
    });

    it.each([
      [
        "the request cannot be posted",
        () => {
          window.postMessage.mockImplementation(() => {
            throw new DOMException("The object could not be cloned.", "DataCloneError");
          });
          return undefined;
        },
      ],
      ["the signal is not an AbortSignal", () => ({})],
    ])("should step aside when %s", async (_, setUp) => {
      expect.assertions(1);
      const signal = setUp();
      await expect(service.request(defaultRequest(), { signal })).resolves.toMatchObject({
        outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE,
      });
    });

    it("should step aside even when the signal cannot remove its abort listener", async () => {
      expect.assertions(1);
      const result = service.request(defaultRequest(), { signal: { addEventListener: jest.fn() } });
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toMatchObject({ outcome: PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE });
    });

    it("should reject with the abort reason, without posting, when the signal is already aborted", async () => {
      expect.assertions(2);
      const controller = new AbortController();
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      await expect(service.request(defaultRequest(), { signal: controller.signal })).rejects.toBe(
        controller.signal.reason,
      );
      expect(window.postMessage).not.toHaveBeenCalled();
    });

    it.each([
      ["before", false],
      ["after", true],
    ])(
      "should reject with the abort reason and cancel when the page aborts %s the bridge received it",
      async (_, isReceived) => {
        expect.assertions(2);
        const controller = new AbortController();
        const result = service.request(defaultRequest(), { signal: controller.signal, answerTimeout: 300000 });
        const messageFromThePage = nextMessageFromThePage();
        if (isReceived) {
          answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
          await flushPortMessages();
        }
        controller.abort();
        await expect(result).rejects.toBe(controller.signal.reason);
        await expect(messageFromThePage).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
      },
    );
  });
});
