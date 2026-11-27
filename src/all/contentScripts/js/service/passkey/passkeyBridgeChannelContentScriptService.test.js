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
  PASSKEY_CANCEL_TYPE,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultHookMessageEvent } from "../../controller/relayPasskeyRequestContentScriptController.test.data";

describe("PasskeyBridgeChannelContentScriptService", () => {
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
    channels = [];
    patchPort = newPatchPort();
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

  describe("::open", () => {
    it("should open the channel of a request of the patch and tell the patch it received it", () => {
      expect.assertions(2);
      const channel = PasskeyBridgeChannelContentScriptService.open(defaultHookMessageEvent(patchPort));
      expect(channel.port).toBe(patchPort);
      expect(patchPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER]]);
    });

    it.each([
      ["that are not passkey requests", () => ({ data: { type: "something-else" } })],
      ["dispatched by a script of the page", () => ({ isTrusted: false })],
      ["posted from an opaque origin while the page has its URL origin", () => ({ origin: "null" })],
      ["posted by another window", () => ({ source: {} })],
      ["posted from another origin", () => ({ origin: "https://attacker.example" })],
      ["without data", () => ({ data: null })],
      ["without a port", () => ({ ports: [] })],
      ["with two ports", () => ({ ports: [patchPort, newPatchPort()] })],
      ["with a port that is not a MessagePort", () => ({ ports: [{ postMessage: jest.fn() }] })],
    ])("should not open a channel for window messages %s, nor answer them", (_, override) => {
      expect.assertions(2);
      const channel = PasskeyBridgeChannelContentScriptService.open(defaultHookMessageEvent(patchPort, override()));
      expect(channel).toBeNull();
      expect(patchPort.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("::signal", () => {
    it("should be aborted when the patch cancels the request, and only then", () => {
      expect.assertions(2);
      const channel = PasskeyBridgeChannelContentScriptService.open(defaultHookMessageEvent(patchPort));
      patchPort.onmessage({ data: { type: "something-else" } });
      expect(channel.signal.aborted).toBe(false);
      patchPort.onmessage({ data: { type: PASSKEY_CANCEL_TYPE } });
      expect(channel.signal.aborted).toBe(true);
    });
  });

  describe("::notifyTaken, ::postAnswer and ::stepAside", () => {
    it("should tell the patch that passbolt took the request, then give it the answer", () => {
      expect.assertions(1);
      const channel = PasskeyBridgeChannelContentScriptService.open(defaultHookMessageEvent(patchPort));
      const answer = { success: true, result: { action: "answer", credential: { id: "AAEC" } } };
      channel.notifyTaken();
      channel.postAnswer(answer);
      expect(patchPort.postMessage.mock.calls).toStrictEqual([
        [PASSKEY_RECEIVED_ANSWER],
        [PASSKEY_TAKEN_ANSWER],
        [answer],
      ]);
    });

    it("should tell the patch to let the browser handle the request", () => {
      expect.assertions(1);
      const channel = PasskeyBridgeChannelContentScriptService.open(defaultHookMessageEvent(patchPort));
      channel.stepAside();
      expect(patchPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_RECEIVED_ANSWER], [PASSKEY_STEP_ASIDE_ANSWER]]);
    });
  });
});
