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
import { defaultPatchMessageEvent } from "../service/passkey/passkeyBridgeChannelContentScriptService.test.data";
import { requestsLongerInJsonThanTheirValues } from "../service/passkey/passkeyRequestSerializer.test.data";

describe("RelayPasskeyRequestContentScriptController", () => {
  let channels, patchPort;

  /**
   * A new port the patch could transfer with a request. Its messages are spied on.
   * @returns {MessagePort}
   */
  const newPatchPort = () => {
    const channel = new MessageChannel();
    channels.push(channel);
    jest.spyOn(channel.port1, "postMessage");
    return channel.port1;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    channels = [];
    patchPort = newPatchPort();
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
     * Make the controller handle a window message posted by the patch.
     * @param {MessagePort} port The port the patch transferred.
     * @param {object} data Fields of the event to override.
     * @returns {Promise<void>}
     */
    const postAsThePatch = (port = patchPort, data = {}) =>
      new RelayPasskeyRequestContentScriptController()._exec(defaultPatchMessageEvent(port, data));

    it("should tell the patch it received the request, then give it the answer", async () => {
      expect.assertions(1);
      await postAsThePatch();
      expect(patchPort.postMessage.mock.calls).toStrictEqual([
        [{ success: true, result: { action: "received" } }],
        [{ success: true, result: { action: "step-aside" } }],
      ]);
    });

    it("should tell the patch when passbolt shows the request to the user, before the answer", async () => {
      expect.assertions(1);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async (_, __, onTaken) => {
        onTaken();
        return PASSKEY_STEP_ASIDE_ANSWER;
      });
      await postAsThePatch();
      expect(patchPort.postMessage.mock.calls).toStrictEqual([
        [PASSKEY_RECEIVED_ANSWER],
        [{ success: true, result: { action: "taken" } }],
        [PASSKEY_STEP_ASIDE_ANSWER],
      ]);
    });

    it("should step aside when the request cannot be relayed", async () => {
      expect.assertions(1);
      await postAsThePatch(patchPort, { data: defaultPasskeyRequestDto({ version: 2 }) });
      expect(patchPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER], [PASSKEY_STEP_ASIDE_ANSWER]]);
    });

    it("should not answer the patch when it cancelled the request", async () => {
      expect.assertions(1);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async () => null);
      await postAsThePatch();
      expect(patchPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER]]);
    });

    it("should abort the relay when the patch cancels the request", async () => {
      expect.assertions(2);
      let signal;
      PasskeyBridgeContentScriptService.relay.mockImplementation(async (_, relaySignal) => {
        signal = relaySignal;
        return null;
      });
      await postAsThePatch();
      patchPort.onmessage({ data: { type: "something-else" } });
      expect(signal.aborted).toBe(false);
      patchPort.onmessage({ data: { type: PASSKEY_CANCEL_TYPE } });
      expect(signal.aborted).toBe(true);
    });

    it("should ignore window messages that are not requests of the patch", async () => {
      expect.assertions(2);
      await postAsThePatch(patchPort, { isTrusted: false });
      expect(PasskeyBridgeContentScriptService.relay).not.toHaveBeenCalled();
      expect(patchPort.postMessage).not.toHaveBeenCalled();
    });
  });
});
