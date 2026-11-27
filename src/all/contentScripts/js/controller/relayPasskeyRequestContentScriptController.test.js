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
import { PASSKEY_CHANNEL_STEP_ASIDE_ANSWER } from "../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyChannelRequestData } from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import { requestsLongerInJsonThanTheirValues } from "../service/passkey/passkeyRequestSerializer.test.data";

describe("RelayPasskeyRequestContentScriptController", () => {
  let channel, signal, controller;

  beforeEach(() => {
    channel = { notifyTaken: jest.fn(), postAnswer: jest.fn(), stepAside: jest.fn() };
    signal = new AbortController().signal;
    controller = new RelayPasskeyRequestContentScriptController(channel, "1", signal);
    jest
      .spyOn(PasskeyBridgeContentScriptService, "relay")
      .mockImplementation(async () => PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("RelayPasskeyRequestContentScriptController::exec", () => {
    it("should relay the request with the patch's cancel and return the answer", async () => {
      expect.assertions(2);
      const answer = await controller.exec(defaultPasskeyChannelRequestData());
      expect(PasskeyBridgeContentScriptService.relay).toHaveBeenCalledWith(
        defaultPasskeyChannelRequestData(),
        signal,
        expect.any(Function),
      );
      expect(answer).toStrictEqual(PASSKEY_CHANNEL_STEP_ASIDE_ANSWER);
    });

    it("should tell the patch when passbolt shows the request to the user", async () => {
      expect.assertions(1);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async (_, __, onTaken) => {
        onTaken();
        return null;
      });
      await controller.exec(defaultPasskeyChannelRequestData());
      expect(channel.notifyTaken).toHaveBeenCalledWith("1");
    });

    it("should check the copy, not the request the page can still change", async () => {
      expect.assertions(1);
      let reads = 0;
      const data = defaultPasskeyChannelRequestData();
      Object.defineProperty(data, "requestType", {
        enumerable: true,
        get: () => (reads++ === 0 ? "get" : "store"),
      });
      await controller.exec(data);
      expect(PasskeyBridgeContentScriptService.relay.mock.calls[0][0].requestType).toBe("get");
    });

    it.each([
      ["of an unknown request type", { requestType: "store" }],
      ["without a request type", { requestType: undefined }],
    ])("should step aside without contacting the background on requests %s", async (_, override) => {
      expect.assertions(2);
      const promise = controller.exec(defaultPasskeyChannelRequestData(override));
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
      const promise = controller.exec(defaultPasskeyChannelRequestData(override));
      await expect(promise).rejects.toThrow();
      expect(PasskeyBridgeContentScriptService.relay).not.toHaveBeenCalled();
    });
  });

  describe("RelayPasskeyRequestContentScriptController::_exec", () => {
    it.each([
      ["passbolt's answer", { success: true, error: null, data: { credential: { id: "AAEC" } } }],
      ["no answer when there is none to give", null],
    ])("should give the patch %s on the channel", async (_, answer) => {
      expect.assertions(2);
      PasskeyBridgeContentScriptService.relay.mockImplementation(async () => answer);
      await controller._exec(defaultPasskeyChannelRequestData());
      expect(channel.postAnswer).toHaveBeenCalledWith("1", answer);
      expect(channel.stepAside).not.toHaveBeenCalled();
    });

    it("should tell the patch to step aside when the request cannot be relayed", async () => {
      expect.assertions(2);
      await controller._exec(defaultPasskeyChannelRequestData({ requestType: "store" }));
      expect(channel.stepAside).toHaveBeenCalledWith("1");
      expect(channel.postAnswer).not.toHaveBeenCalled();
    });
  });
});
