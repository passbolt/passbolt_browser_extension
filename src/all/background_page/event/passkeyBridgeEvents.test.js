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
import PasskeyRequestController from "../controller/passkey/passkeyRequestController";
import PasskeyBridgePortService from "../service/passkey/passkeyBridgePortService";
import { PASSKEY_REPLACED_ANSWER, PASSKEY_STEP_ASIDE_ANSWER } from "../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto } from "../../common/passkey/passkeyBridgeProtocol.test.data";
import GetActiveAccountService from "../service/account/getActiveAccountService";
import AccountEntity from "../model/entity/account/accountEntity";
import { defaultAccountDto } from "../model/entity/account/accountEntity.test.data";
import { defaultBridgeSender, mockBridgePort } from "./passkeyBridgeEvents.test.data";

describe("PasskeyBridgeEvents", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(GetActiveAccountService, "get").mockResolvedValue(new AccountEntity(defaultAccountDto()));
    jest.spyOn(PasskeyRequestController.prototype, "_exec");
  });

  describe("PasskeyBridgeEvents::listen", () => {
    it("should listen to the bridge as soon as the port connects", () => {
      expect.assertions(2);
      const port = mockBridgePort();
      PasskeyBridgeEvents.listen(port);
      expect(port.onMessage.addListener).toHaveBeenCalledTimes(1);
      expect(port.onDisconnect.addListener).toHaveBeenCalledTimes(1);
    });

    it("should not listen to a port from a prerendered document", () => {
      expect.assertions(2);
      const port = mockBridgePort(defaultBridgeSender({ documentLifecycle: "prerender" }));
      PasskeyBridgeEvents.listen(port);
      expect(port.onMessage.addListener).not.toHaveBeenCalled();
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should hand the request to the passkey request controller, answer, then close the port", async () => {
      expect.assertions(3);
      const port = mockBridgePort();
      const message = defaultPasskeyRequestDto();
      PasskeyBridgeEvents.listen(port);
      await port.emitMessage(message);
      expect(PasskeyRequestController.prototype._exec).toHaveBeenCalledWith(message);
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should ignore any message after the first one", async () => {
      expect.assertions(2);
      const port = mockBridgePort();
      PasskeyBridgeEvents.listen(port);
      await port.emitMessage(defaultPasskeyRequestDto());
      await port.emitMessage(defaultPasskeyRequestDto({ requestType: "create" }));
      expect(PasskeyRequestController.prototype._exec).toHaveBeenCalledTimes(1);
      expect(port.postMessage).toHaveBeenCalledTimes(1);
    });

    it("should ignore a second message sent before the first one is answered", async () => {
      expect.assertions(2);
      const port = mockBridgePort();
      PasskeyBridgeEvents.listen(port);
      const firstMessage = port.emitMessage(defaultPasskeyRequestDto());
      const secondMessage = port.emitMessage(defaultPasskeyRequestDto({ requestType: "create" }));
      await Promise.all([firstMessage, secondMessage]);
      expect(PasskeyRequestController.prototype._exec).toHaveBeenCalledTimes(1);
      expect(port.postMessage).toHaveBeenCalledTimes(1);
    });

    it("should close the open port of a tab when a newer one connects, and only tell it so", async () => {
      expect.assertions(3);
      const previousPort = mockBridgePort();
      const newerPort = mockBridgePort();
      GetActiveAccountService.get.mockImplementationOnce(async () => {
        PasskeyBridgeEvents.listen(newerPort);
        return new AccountEntity(defaultAccountDto());
      });
      PasskeyBridgeEvents.listen(previousPort);
      await previousPort.emitMessage(defaultPasskeyRequestDto());
      expect(previousPort.disconnect).toHaveBeenCalledTimes(1);
      expect(previousPort.postMessage.mock.calls).toStrictEqual([[PASSKEY_REPLACED_ANSWER]]);
      expect(newerPort.disconnect).not.toHaveBeenCalled();
    });
  });
});
