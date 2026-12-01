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
import { defaultBridgeSender, mockBridgePort } from "../../event/passkeyBridgeEvents.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import PortManager from "../../sdk/port/portManager";
import { QuickAccessService } from "../ui/quickAccess.service";
import WorkerService from "../worker/workerService";
import PasskeyBridgePortService from "./passkeyBridgePortService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";

describe("PendingPasskeyRequestService", () => {
  const preparedRequest = { options: {}, rpId: "example.com", clientDataJson: new Uint8Array() };
  const pendingRequest = { requestType: "create", preparedRequest };
  const userAnswer = { success: true, result: { action: "answer", credential: { id: "credential-id" } } };
  let quickAccessPort;

  /**
   * A bridge port the background tracks as the open one of its document.
   * @param {object} [sender] The sender of the port.
   * @returns {object}
   */
  const openBridgePort = (sender = defaultBridgeSender()) => {
    const port = mockBridgePort(sender);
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
    return [...PendingPasskeyRequestService.pendingByRequestId.keys()][0];
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    PendingPasskeyRequestService.pendingByRequestId = new Map();
    quickAccessPort = { _port: mockRuntimePort(), emit: jest.fn() };
    jest.spyOn(QuickAccessService, "isAttachedModeAvailable").mockReturnValue(false);
    jest.spyOn(QuickAccessService, "openInDetachedMode").mockResolvedValue({ tabs: [{ id: 7 }] });
    jest.spyOn(WorkerService, "waitExists").mockResolvedValue();
    jest.spyOn(WorkerService, "get").mockResolvedValue({ port: quickAccessPort });
    jest.spyOn(WorkerService, "emitOnConnectedWorkersInTab").mockResolvedValue();
  });

  describe("::waitForUser", () => {
    it("should show the request in QuickAccess, tell the hook passbolt took it, then answer what the user decided", async () => {
      expect.assertions(5);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.waitForUser(bridgePort, pendingRequest);
      const requestId = await waitForQuickAccess();
      expect(QuickAccessService.openInDetachedMode).toHaveBeenCalledWith([
        { name: "feature", value: "passkey-create" },
        { name: "requestId", value: requestId },
      ]);
      expect(WorkerService.get).toHaveBeenCalledWith("QuickAccess", 7);
      expect(bridgePort.postMessage).toHaveBeenCalledWith({ success: true, result: { action: "taken" } });
      PendingPasskeyRequestService.settle(requestId, userAnswer);
      await expect(answer).resolves.toBe(userAnswer);
      expect(PendingPasskeyRequestService.pendingByRequestId.size).toBe(0);
    });

    it("should open QuickAccess on the feature of the request type", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(openBridgePort(), { requestType: "get", preparedRequest, passkeys: [] });
      const requestId = await waitForQuickAccess();
      expect(QuickAccessService.openInDetachedMode).toHaveBeenCalledWith([
        { name: "feature", value: "passkey-get" },
        { name: "requestId", value: requestId },
      ]);
    });

    it("should step aside when the user closes QuickAccess", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      await waitForQuickAccess();
      quickAccessPort._port.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
    });

    it("should forget the request and close QuickAccess when the bridge disconnects", async () => {
      expect.assertions(3);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.waitForUser(bridgePort, pendingRequest);
      const requestId = await waitForQuickAccess();
      bridgePort.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
      expect(() => PendingPasskeyRequestService.get(requestId)).toThrow("The passkey request is no longer pending.");
      expect(quickAccessPort.emit).toHaveBeenCalledWith("passbolt.passkey.request-ended");
    });

    it("should not close QuickAccess when the user's own decision ends the request", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      PendingPasskeyRequestService.settle(requestId, userAnswer);
      await answer;
      expect(quickAccessPort.emit).not.toHaveBeenCalled();
    });

    it("should not throw when QuickAccess is already closed as the bridge disconnects", async () => {
      expect.assertions(1);
      quickAccessPort.emit.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.waitForUser(bridgePort, pendingRequest);
      await waitForQuickAccess();
      bridgePort.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
    });

    it("should keep the first answer", async () => {
      expect.assertions(1);
      const answer = PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      PendingPasskeyRequestService.settle(requestId, userAnswer);
      quickAccessPort._port.emitDisconnect();
      await expect(answer).resolves.toBe(userAnswer);
    });

    it("should open the attached QuickAccess popup when the browser has one", async () => {
      expect.assertions(2);
      QuickAccessService.isAttachedModeAvailable.mockReturnValue(true);
      jest.spyOn(QuickAccessService, "open").mockResolvedValue("worker-id");
      jest.spyOn(PortManager, "isPortExist").mockReturnValue(true);
      jest.spyOn(PortManager, "getPortById").mockReturnValue(quickAccessPort);
      const answer = PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      expect(PortManager.getPortById).toHaveBeenCalledWith("worker-id");
      PendingPasskeyRequestService.settle(requestId, userAnswer);
      await expect(answer).resolves.toBe(userAnswer);
    });

    it("should step aside without opening QuickAccess when the bridge disconnected before", async () => {
      expect.assertions(2);
      const bridgePort = openBridgePort();
      PasskeyBridgePortService.forgetPort(bridgePort);
      const answer = await PendingPasskeyRequestService.waitForUser(bridgePort, pendingRequest);
      expect(answer).toStrictEqual({ success: true, result: { action: "step-aside" } });
      expect(QuickAccessService.openInDetachedMode).not.toHaveBeenCalled();
    });

    it("should forget the request when QuickAccess does not connect", async () => {
      expect.assertions(3);
      const error = new Error("Could not find worker QuickAccess for tab 7.");
      WorkerService.waitExists.mockRejectedValue(error);
      const bridgePort = openBridgePort();
      await expect(PendingPasskeyRequestService.waitForUser(bridgePort, pendingRequest)).rejects.toBe(error);
      expect(PendingPasskeyRequestService.pendingByRequestId.size).toBe(0);
      expect(bridgePort.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("::hold", () => {
    const conditionalRequest = { requestType: "get", preparedRequest, passkeys: [] };

    /**
     * Wait until the request is held.
     * @returns {Promise<string>} The id the request is held under.
     */
    const waitForHold = async () => {
      while (PendingPasskeyRequestService.pendingByRequestId.size === 0) {
        await Promise.resolve();
      }
      return [...PendingPasskeyRequestService.pendingByRequestId.keys()][0];
    };

    it("should hold the request without showing anything, then answer what the user picked", async () => {
      expect.assertions(4);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.hold(bridgePort, conditionalRequest);
      const requestId = await waitForHold();
      expect(PendingPasskeyRequestService.get(requestId)).toBe(conditionalRequest);
      expect(QuickAccessService.openInDetachedMode).not.toHaveBeenCalled();
      PendingPasskeyRequestService.settle(requestId, userAnswer);
      await expect(answer).resolves.toBe(userAnswer);
      expect(PendingPasskeyRequestService.pendingByRequestId.size).toBe(0);
    });

    it("should step aside and forget the request when the bridge disconnects", async () => {
      expect.assertions(2);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.hold(bridgePort, conditionalRequest);
      await waitForHold();
      bridgePort.emitDisconnect();
      await expect(answer).resolves.toStrictEqual({ success: true, result: { action: "step-aside" } });
      expect(PendingPasskeyRequestService.pendingByRequestId.size).toBe(0);
    });

    it("should tell the in-form call-to-actions and menu of the tab when the request of its top document comes and goes", async () => {
      expect.assertions(2);
      const bridgePort = openBridgePort();
      const answer = PendingPasskeyRequestService.hold(bridgePort, conditionalRequest);
      await waitForHold();
      const inFormWorkers = ["InFormCallToAction", "InFormMenu"];
      expect(WorkerService.emitOnConnectedWorkersInTab).toHaveBeenCalledWith(
        "passbolt.passkey.conditional-request-changed",
        inFormWorkers,
        42,
      );
      bridgePort.emitDisconnect();
      await answer;
      expect(WorkerService.emitOnConnectedWorkersInTab).toHaveBeenCalledTimes(2);
    });

    it("should step aside without holding the request when the bridge disconnected before", async () => {
      expect.assertions(2);
      const bridgePort = openBridgePort();
      PasskeyBridgePortService.forgetPort(bridgePort);
      const answer = await PendingPasskeyRequestService.hold(bridgePort, conditionalRequest);
      expect(answer).toStrictEqual({ success: true, result: { action: "step-aside" } });
      expect(PendingPasskeyRequestService.pendingByRequestId.size).toBe(0);
    });
  });

  describe("::findHeldInTab", () => {
    const conditionalRequest = { requestType: "get", preparedRequest, passkeys: [] };

    /**
     * Wait until the given number of requests wait.
     * @param {number} count The number of requests.
     * @returns {Promise<void>}
     */
    const waitForRequests = async (count) => {
      while (PendingPasskeyRequestService.pendingByRequestId.size < count) {
        await Promise.resolve();
      }
    };

    it("should find the conditional request held for the top document of the tab only", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.hold(openBridgePort(), conditionalRequest);
      PendingPasskeyRequestService.hold(
        openBridgePort(defaultBridgeSender({ tab: { id: 43, url: "https://webauthn.io/" } })),
        conditionalRequest,
      );
      await waitForRequests(2);
      expect(PendingPasskeyRequestService.findHeldInTab(42)).toStrictEqual([
        { requestId: expect.any(String), pendingRequest: conditionalRequest },
      ]);
    });

    it("should not find a request shown in QuickAccess, or one whose port another port replaced", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(
        openBridgePort(defaultBridgeSender({ documentId: "document-1" })),
        pendingRequest,
      );
      await waitForQuickAccess();
      PendingPasskeyRequestService.hold(
        openBridgePort(defaultBridgeSender({ documentId: "document-2" })),
        conditionalRequest,
      );
      await waitForRequests(2);
      openBridgePort(defaultBridgeSender({ documentId: "document-2" }));
      expect(PendingPasskeyRequestService.findHeldInTab(42)).toStrictEqual([]);
    });
  });

  describe("::findHeldForField", () => {
    it("should find the conditional request held for the top document of the tab, on a username field only", async () => {
      expect.assertions(4);
      const conditionalRequest = { requestType: "get", preparedRequest, passkeys: [] };
      expect(PendingPasskeyRequestService.findHeldForField(42, "username")).toBeNull();
      PendingPasskeyRequestService.hold(openBridgePort(), conditionalRequest);
      while (PendingPasskeyRequestService.pendingByRequestId.size < 1) {
        await Promise.resolve();
      }
      expect(PendingPasskeyRequestService.findHeldForField(42, "username")).toStrictEqual({
        requestId: expect.any(String),
        pendingRequest: conditionalRequest,
      });
      expect(PendingPasskeyRequestService.findHeldForField(42, "password")).toBeNull();
      expect(PendingPasskeyRequestService.findHeldForField(42, "otp")).toBeNull();
    });

    it("should find the conditional request held for the tab on any field whose autocomplete asks for a passkey", async () => {
      expect.assertions(4);
      const conditionalRequest = { requestType: "get", preparedRequest, passkeys: [] };
      expect(PendingPasskeyRequestService.findHeldForField(42, "password", true)).toBeNull();
      PendingPasskeyRequestService.hold(openBridgePort(), conditionalRequest);
      while (PendingPasskeyRequestService.pendingByRequestId.size < 1) {
        await Promise.resolve();
      }
      const heldRequest = { requestId: expect.any(String), pendingRequest: conditionalRequest };
      expect(PendingPasskeyRequestService.findHeldForField(42, "password", true)).toStrictEqual(heldRequest);
      expect(PendingPasskeyRequestService.findHeldForField(42, "otp", true)).toStrictEqual(heldRequest);
      expect(PendingPasskeyRequestService.findHeldForField(42, "password", false)).toBeNull();
    });
  });

  describe("::getHeldChoicesForField and ::countHeldPasskeysForField", () => {
    const passkey = resourcePasskeyDto();
    const conditionalRequest = { requestType: "get", preparedRequest, passkeys: new ResourcesCollection([passkey]) };

    it("should give the held request and its passkeys, as the user picks from them, on a field that offers them", async () => {
      expect.assertions(2);
      PendingPasskeyRequestService.hold(openBridgePort(), conditionalRequest);
      while (PendingPasskeyRequestService.pendingByRequestId.size < 1) {
        await Promise.resolve();
      }
      expect(PendingPasskeyRequestService.getHeldChoicesForField(42, "password", true)).toStrictEqual({
        requestId: [...PendingPasskeyRequestService.pendingByRequestId.keys()][0],
        passkeys: [{ id: passkey.id, name: passkey.metadata.name, username: passkey.metadata.username }],
      });
      expect(PendingPasskeyRequestService.countHeldPasskeysForField(42, "username")).toStrictEqual(1);
    });

    it("should give no request and no passkey on a field that does not offer them", async () => {
      expect.assertions(2);
      PendingPasskeyRequestService.hold(openBridgePort(), conditionalRequest);
      while (PendingPasskeyRequestService.pendingByRequestId.size < 1) {
        await Promise.resolve();
      }
      expect(PendingPasskeyRequestService.getHeldChoicesForField(42, "password")).toStrictEqual({
        requestId: null,
        passkeys: [],
      });
      expect(PendingPasskeyRequestService.countHeldPasskeysForField(42, "otp")).toStrictEqual(0);
    });

    it("should give no request and no passkey when the tab holds none", () => {
      expect.assertions(2);
      expect(PendingPasskeyRequestService.getHeldChoicesForField(42, "username")).toStrictEqual({
        requestId: null,
        passkeys: [],
      });
      expect(PendingPasskeyRequestService.countHeldPasskeysForField(42, "username")).toStrictEqual(0);
    });
  });

  describe("::getPasskeyChoices", () => {
    it("should give the passkeys of the request without their secret", () => {
      expect.assertions(1);
      const passkey = resourcePasskeyDto();
      const choices = PendingPasskeyRequestService.getPasskeyChoices({
        passkeys: new ResourcesCollection([passkey]),
      });
      expect(choices).toStrictEqual([
        { id: passkey.id, name: passkey.metadata.name, username: passkey.metadata.username },
      ]);
    });
  });

  describe("::get", () => {
    it("should give the request waiting under the id", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      expect(PendingPasskeyRequestService.get(requestId)).toBe(pendingRequest);
    });

    it("should refuse a request whose bridge port another port of its document replaced", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      openBridgePort();
      expect(() => PendingPasskeyRequestService.get(requestId)).toThrow("The passkey request is no longer pending.");
    });

    it("should refuse an id no request waits under", () => {
      expect.assertions(1);
      expect(() => PendingPasskeyRequestService.get("d57c10f5-639d-5160-9c81-8a0c6c4ec856")).toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });

  describe("::assertPending", () => {
    it("should accept a request waiting for the user", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      expect(() => PendingPasskeyRequestService.assertPending(requestId)).not.toThrow();
    });

    it("should refuse a request whose bridge port another port of its document replaced", async () => {
      expect.assertions(1);
      PendingPasskeyRequestService.waitForUser(openBridgePort(), pendingRequest);
      const requestId = await waitForQuickAccess();
      openBridgePort();
      expect(() => PendingPasskeyRequestService.assertPending(requestId)).toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });
});
