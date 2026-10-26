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
import PasskeyBridgeLivenessContentScriptService from "../service/passkey/passkeyBridgeLivenessContentScriptService";

describe("PasskeyBridgeEvents", () => {
  beforeEach(() => {
    window.addEventListener = jest.fn();
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "claim").mockReturnValue(true);
    jest.spyOn(PasskeyBridgeLivenessContentScriptService, "isAlive").mockReturnValue(true);
    jest.spyOn(RelayPasskeyRequestContentScriptController.prototype, "_exec").mockImplementation(async () => {});
  });

  afterEach(() => {
    delete window.addEventListener;
    jest.restoreAllMocks();
  });

  describe("PasskeyBridgeEvents::listen", () => {
    it("should relay every window message through the controller, before the page's own listeners", async () => {
      expect.assertions(2);
      PasskeyBridgeEvents.listen();
      expect(window.addEventListener).toHaveBeenCalledWith("message", expect.any(Function), {
        capture: true,
        signal: expect.any(AbortSignal),
      });

      const event = { data: {} };
      await window.addEventListener.mock.calls[0][1](event);
      expect(RelayPasskeyRequestContentScriptController.prototype._exec).toHaveBeenCalledWith(event);
    });

    it("should not listen when a live bridge already serves the document", () => {
      expect.assertions(1);
      PasskeyBridgeLivenessContentScriptService.claim.mockReturnValue(false);
      PasskeyBridgeEvents.listen();
      expect(window.addEventListener).not.toHaveBeenCalled();
    });

    it("should stay silent and stop listening once its extension context is gone, so the live bridge answers", async () => {
      expect.assertions(2);
      PasskeyBridgeEvents.listen();
      const [, listener, { signal }] = window.addEventListener.mock.calls[0];
      PasskeyBridgeLivenessContentScriptService.isAlive.mockReturnValue(false);

      await listener({ data: {} });

      expect(RelayPasskeyRequestContentScriptController.prototype._exec).not.toHaveBeenCalled();
      expect(signal.aborted).toBe(true);
    });
  });
});
