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
import { mockRuntimePort } from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import { mockBridgePort } from "../../event/passkeyBridgeEvents.test.data";
import PortManager from "../../sdk/port/portManager";
import { QuickAccessService } from "../ui/quickAccess.service";
import WorkerService from "../worker/workerService";
import PasskeyBridgePortService from "./passkeyBridgePortService";
import PendingPasskeyCreateService from "./pendingPasskeyCreateService";

describe("PendingPasskeyCreateService", () => {
  const preparedRequest = { options: {}, rpId: "example.com", clientDataJson: new Uint8Array() };
  const userAnswer = { success: true, result: { action: "answer", credential: { id: "credential-id" } } };
  let quickAccessPort;

  /**
   * A bridge port the background tracks as the open one of its document.
   * @returns {object}
   */
  const openBridgePort = () => {
    const port = mockBridgePort();
    PasskeyBridgePortService.replaceDocumentPort(port);
    return port;
  };

  /**
   * Wait until the request waits for the user in QuickAccess.
   * @returns {Promise<string>} The request id QuickAccess was opened with.
   */
  const waitForQuickAccess = async () => {
    while (quickAccessPort._port.onDisconnect.addListener.mock.calls.length === 0) {
      await Promise.resolve();
    }
    return [...PendingPasskeyCreateService.pendingByRequestId.keys()][0];
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    PendingPasskeyCreateService.pendingByRequestId = new Map();
    quickAccessPort = { _port: mockRuntimePort(), emit: jest.fn() };
    jest.spyOn(QuickAccessService, "isAttachedModeAvailable").mockReturnValue(false);
    jest.spyOn(QuickAccessService, "openInDetachedMode").mockResolvedValue({ tabs: [{ id: 7 }] });
    jest.spyOn(WorkerService, "waitExists").mockResolvedValue();
    jest.spyOn(WorkerService, "get").mockResolvedValue({ port: quickAccessPort });
  });

  describe("::waitForUser", () => {
    it("should show the request in QuickAccess, tell the hook passbolt took it, then answer what the user decided", async () => {
      expect.assertions(5);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyCreateService.waitForUser(bridgePort, preparedRequest);
      const requestId = await waitForQuickAccess();
      expect(QuickAccessService.openInDetachedMode).toHaveBeenCalledWith([
        { name: "feature", value: "passkey-create" },
        { name: "requestId", value: requestId },
      ]);
      expect(WorkerService.get).toHaveBeenCalledWith("QuickAccess", 7);
      expect(bridgePort.postMessage).toHaveBeenCalledWith({ success: true, result: { action: "taken" } });
      PendingPasskeyCreateService.settle(requestId, userAnswer);
      await expect(answer).resolves.toBe(userAnswer);
      expect(PendingPasskeyCreateService.pendingByRequestId.size).toBe(0);
    });

    it("should step aside when the user closes QuickAccess", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      await waitForQuickAccess();
      quickAccessPort._port.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
    });

    it("should forget the request and close QuickAccess when the bridge disconnects", async () => {
      expect.assertions(3);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyCreateService.waitForUser(bridgePort, preparedRequest);
      const requestId = await waitForQuickAccess();
      bridgePort.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
      expect(() => PendingPasskeyCreateService.get(requestId)).toThrow("The passkey request is no longer pending.");
      expect(quickAccessPort.emit).toHaveBeenCalledWith("passbolt.passkey.create-request-ended");
    });

    it("should not close QuickAccess when the user's own decision ends the request", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      const requestId = await waitForQuickAccess();
      PendingPasskeyCreateService.settle(requestId, userAnswer);
      await answer;
      expect(quickAccessPort.emit).not.toHaveBeenCalled();
    });

    it("should not throw when QuickAccess is already closed as the bridge disconnects", async () => {
      expect.assertions(1);
      quickAccessPort.emit.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyCreateService.waitForUser(bridgePort, preparedRequest);
      await waitForQuickAccess();
      bridgePort.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
    });

    it("should keep the first answer", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      const requestId = await waitForQuickAccess();
      PendingPasskeyCreateService.settle(requestId, userAnswer);
      quickAccessPort._port.emitDisconnect();
      await expect(answer).resolves.toBe(userAnswer);
    });

    it("should open the attached QuickAccess popup when the browser has one", async () => {
      expect.assertions(2);
      QuickAccessService.isAttachedModeAvailable.mockReturnValue(true);
      jest.spyOn(QuickAccessService, "open").mockResolvedValue("worker-id");
      jest.spyOn(PortManager, "isPortExist").mockReturnValue(true);
      jest.spyOn(PortManager, "getPortById").mockReturnValue(quickAccessPort);
      const answer = PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      const requestId = await waitForQuickAccess();
      expect(PortManager.getPortById).toHaveBeenCalledWith("worker-id");
      PendingPasskeyCreateService.settle(requestId, userAnswer);
      await expect(answer).resolves.toBe(userAnswer);
    });

    it("should forget the request when QuickAccess does not connect", async () => {
      expect.assertions(3);
      const error = new Error("Could not find worker QuickAccess for tab 7.");
      WorkerService.waitExists.mockRejectedValue(error);
      const bridgePort = openBridgePort();
      await expect(PendingPasskeyCreateService.waitForUser(bridgePort, preparedRequest)).rejects.toBe(error);
      expect(PendingPasskeyCreateService.pendingByRequestId.size).toBe(0);
      expect(bridgePort.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("::get", () => {
    it("should give the prepared request waiting under the id", async () => {
      expect.assertions(1);
      PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      const requestId = await waitForQuickAccess();
      expect(PendingPasskeyCreateService.get(requestId)).toBe(preparedRequest);
    });

    it("should refuse a request whose bridge port another port of its document replaced", async () => {
      expect.assertions(1);
      PendingPasskeyCreateService.waitForUser(openBridgePort(), preparedRequest);
      const requestId = await waitForQuickAccess();
      openBridgePort();
      expect(() => PendingPasskeyCreateService.get(requestId)).toThrow("The passkey request is no longer pending.");
    });

    it("should refuse an id no request waits under", () => {
      expect.assertions(1);
      expect(() => PendingPasskeyCreateService.get("d57c10f5-639d-5160-9c81-8a0c6c4ec856")).toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });
});
