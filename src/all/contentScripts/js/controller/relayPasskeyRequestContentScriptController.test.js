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
import RelayPasskeyRequestContentScriptController from "./relayPasskeyRequestContentScriptController";
import PasskeyBridgeContentScriptService from "../service/passkey/passkeyBridgeContentScriptService";
import PasskeyStepAsideError from "../../../background_page/error/passkeyStepAsideError";
import {
  PASSKEY_CANCEL_TYPE,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_STEP_ASIDE_ANSWER,
} from "../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto } from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import { defaultHookMessageEvent } from "./relayPasskeyRequestContentScriptController.test.data";
import { requestsLongerInJsonThanTheirValues } from "../service/passkey/passkeyRequestSerializer.test.data";

describe("RelayPasskeyRequestContentScriptController", () => {
  let channels, hookPort;

  /**
   * A new port the hook could transfer with a request. Its messages are spied on.
   * @returns {MessagePort}
   */
  const newHookPort = () => {
    const channel = new MessageChannel();
    channels.push(channel);
    jest.spyOn(channel.port1, "postMessage");
    return channel.port1;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    channels = [];
    hookPort = newHookPort();
    jest.spyOn(PasskeyBridgeContentScriptService, "relay").mockImplementation(async () => PASSKEY_STEP_ASIDE_ANSWER);
    window.location.origin = "https://localhost";
  });

  afterEach(() => {
    for (const channel of channels) {
      channel.port1.close();
      channel.port2.close();
    }
    delete window.location.origin;
    jest.restoreAllMocks();
  });

  describe("RelayPasskeyRequestContentScriptController::exec", () => {
    it("should relay the request and return the answer", async () => {
      expect.assertions(2);
      const signal = new AbortController().signal;
      const onTaken = jest.fn();
      const answer = await new RelayPasskeyRequestContentScriptController().exec(
        defaultPasskeyRequestDto(),
        signal,
        onTaken,
      );
      expect(PasskeyBridgeContentScriptService.relay).toHaveBeenCalledWith(defaultPasskeyRequestDto(), signal, onTaken);
      expect(answer).toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should check the copy, not the request the page can still change", async () => {
      expect.assertions(1);
      let reads = 0;
      const request = defaultPasskeyRequestDto();
      Object.defineProperty(request, "requestType", {
        enumerable: true,
        get: () => (reads++ === 0 ? "get" : "store"),
      });
      await new RelayPasskeyRequestContentScriptController().exec(request, new AbortController().signal);
      expect(PasskeyBridgeContentScriptService.relay.mock.calls[0][0].requestType).toBe("get");
    });

    it.each([
      ["of another version", { version: 2 }],
      ["of an unknown request type", { requestType: "store" }],
    ])("should step aside without contacting the background on requests %s", async (_, override) => {
      expect.assertions(2);
      const promise = new RelayPasskeyRequestContentScriptController().exec(
        defaultPasskeyRequestDto(override),
        new AbortController().signal,
      );
      await expect(promise).rejects.toThrow(PasskeyStepAsideError);
      expect(PasskeyBridgeContentScriptService.relay).not.toHaveBeenCalled();
    });

    it.each([
      ["that cannot be copied", { publicKey: { challenge: () => {} } }],
      ...requestsLongerInJsonThanTheirValues().map(([name, override]) => [
        `longer than the limit in JSON: ${name}`,
        override,
      ]),
    ])("should throw without contacting the background on requests %s", async (_, override) => {
      expect.assertions(2);
      const promise = new RelayPasskeyRequestContentScriptController().exec(
        defaultPasskeyRequestDto(override),
        new AbortController().signal,
      );
      await expect(promise).rejects.toThrow();
      expect(PasskeyBridgeContentScriptService.relay).not.toHaveBeenCalled();
    });
  });

  describe("RelayPasskeyRequestContentScriptController::_exec", () => {
    /**
     * Make the controller handle a window message posted by the hook.
     * @param {MessagePort} port The port the hook transferred.
     * @param {object} data Fields of the event to override.
     * @returns {Promise<void>}
     */
    const postAsTheHook = (port = hookPort, data = {}) =>
      new RelayPasskeyRequestContentScriptController()._exec(defaultHookMessageEvent(port, data));

    it("should tell the hook it received the request, then give it the answer", async () => {
      expect.assertions(1);
      await postAsTheHook();
      expect(hookPort.postMessage.mock.calls).toStrictEqual([
        [{ success: true, result: { action: "received" } }],
        [{ success: true, result: { action: "step-aside" } }],
      ]);
    });

    it("should tell the hook when passbolt shows the request to the user, before the answer", async () => {
      expect.assertions(1);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async (_, __, onTaken) => {
        onTaken();
        return PASSKEY_STEP_ASIDE_ANSWER;
      });
      await postAsTheHook();
      expect(hookPort.postMessage.mock.calls).toStrictEqual([
        [PASSKEY_RECEIVED_ANSWER],
        [{ success: true, result: { action: "taken" } }],
        [PASSKEY_STEP_ASIDE_ANSWER],
      ]);
    });

    it("should step aside when the request cannot be relayed", async () => {
      expect.assertions(1);
      await postAsTheHook(hookPort, { data: defaultPasskeyRequestDto({ version: 2 }) });
      expect(hookPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER], [PASSKEY_STEP_ASIDE_ANSWER]]);
    });

    it("should not answer the hook when it cancelled the request", async () => {
      expect.assertions(1);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async () => null);
      await postAsTheHook();
      expect(hookPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER]]);
    });

    it("should abort the relay when the hook cancels the request", async () => {
      expect.assertions(2);
      let signal;
      PasskeyBridgeContentScriptService.relay.mockImplementation(async (_, relaySignal) => {
        signal = relaySignal;
        return null;
      });
      await postAsTheHook();
      hookPort.onmessage({ data: { type: "something-else" } });
      expect(signal.aborted).toBe(false);
      hookPort.onmessage({ data: { type: PASSKEY_CANCEL_TYPE } });
      expect(signal.aborted).toBe(true);
    });

    it.each([
      ["that are not passkey requests", () => ({ data: { type: "something-else" } })],
      ["dispatched by a script of the page", () => ({ isTrusted: false })],
      ["posted from an opaque origin while the page has its URL origin", () => ({ origin: "null" })],
      ["posted by another window", () => ({ source: {} })],
      ["posted from another origin", () => ({ origin: "https://attacker.example" })],
      ["without data", () => ({ data: null })],
      ["without a port", () => ({ ports: [] })],
      ["with two ports", () => ({ ports: [hookPort, newHookPort()] })],
      ["with a port that is not a MessagePort", () => ({ ports: [{ postMessage: jest.fn() }] })],
    ])("should ignore window messages %s", async (_, override) => {
      expect.assertions(2);
      await postAsTheHook(hookPort, override());
      expect(PasskeyBridgeContentScriptService.relay).not.toHaveBeenCalled();
      expect(hookPort.postMessage).not.toHaveBeenCalled();
    });
  });
});
