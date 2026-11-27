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
import { PasskeyBridgeEvents } from "./passkeyBridgeEvents";
import RelayPasskeyRequestContentScriptController from "../controller/relayPasskeyRequestContentScriptController";
import PasskeyBridgeChannelContentScriptService from "../service/passkey/passkeyBridgeChannelContentScriptService";
import PasskeyBridgeLivenessContentScriptService from "../service/passkey/passkeyBridgeLivenessContentScriptService";
import {
  PASSKEY_CHANNEL_EVENT,
  PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
} from "../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyChannelRequestData } from "../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgeEvents", () => {
  /**
   * The handler the bridge registered for an event of the channel.
   * @param {string} event The event.
   * @returns {Function|undefined}
   */
  const handlerOf = (event) =>
    PasskeyBridgeChannelContentScriptService.prototype.on.mock.calls.find(([name]) => name === event)?.[1];

  beforeEach(() => {
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "claim").mockReturnValue(true);
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "isAlive").mockReturnValue(true);
    jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "on");
    jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "open").mockImplementation(() => {});
    jest.spyOn(PasskeyBridgeChannelContentScriptService.prototype, "postAnswer").mockImplementation(() => {});
    jest.spyOn(RelayPasskeyRequestContentScriptController.prototype, "_exec").mockImplementation(async () => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("PasskeyBridgeEvents::listen", () => {
    it("should offer the channel to the patch", () => {
      expect.assertions(1);
      PasskeyBridgeEvents.listen();
      expect(PasskeyBridgeChannelContentScriptService.prototype.open).toHaveBeenCalledTimes(1);
    });

    it.each([[PASSKEY_CHANNEL_EVENT.CREATE], [PASSKEY_CHANNEL_EVENT.GET]])(
      "should relay the %s requests of the channel through the controller",
      async (event) => {
        expect.assertions(2);
        PasskeyBridgeEvents.listen();
        const signal = new AbortController().signal;
        await handlerOf(event)("1", defaultPasskeyChannelRequestData(), signal);
        const controller = RelayPasskeyRequestContentScriptController.prototype._exec.mock.contexts[0];
        expect(controller).toMatchObject({ messageId: "1", signal });
        expect(RelayPasskeyRequestContentScriptController.prototype._exec).toHaveBeenCalledWith(
          defaultPasskeyChannelRequestData(),
        );
      },
    );

    it("should not offer the channel when a live bridge already serves the document", () => {
      expect.assertions(1);
      PasskeyBridgeLivenessContentScriptService.claim.mockReturnValue(false);
      PasskeyBridgeEvents.listen();
      expect(PasskeyBridgeChannelContentScriptService.prototype.open).not.toHaveBeenCalled();
    });

    it("should tell the patch the channel is unavailable once its extension context is gone", async () => {
      expect.assertions(2);
      PasskeyBridgeEvents.listen();
      PasskeyBridgeLivenessContentScriptService.isAlive.mockReturnValue(false);

      await handlerOf(PASSKEY_CHANNEL_EVENT.GET)("1", defaultPasskeyChannelRequestData(), new AbortController().signal);

      expect(PasskeyBridgeChannelContentScriptService.prototype.postAnswer).toHaveBeenCalledWith(
        "1",
        PASSKEY_CHANNEL_UNAVAILABLE_ANSWER,
      );
      expect(RelayPasskeyRequestContentScriptController.prototype._exec).not.toHaveBeenCalled();
    });
  });
});
