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
import PasskeyBridgePortService from "./passkeyBridgePortService";
import {
  PASSKEY_REPLACED_ANSWER,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto } from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import { defaultBridgeSender, mockBridgePort, senderInTab } from "../../event/passkeyBridgeEvents.test.data";

describe("PasskeyBridgePortService", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    jest.spyOn(console, "debug").mockImplementation(() => {});
  });

  describe("PasskeyBridgePortService::open", () => {
    it("should make the port the open one of its document", () => {
      expect.assertions(2);
      const port = mockBridgePort();
      expect(PasskeyBridgePortService.open(port)).toBe(true);
      expect(PasskeyBridgePortService.isOpen(port)).toBe(true);
    });

    it.each([
      ["a prerendered document", defaultBridgeSender({ documentLifecycle: "prerender" })],
      ["no tab", defaultBridgeSender({ tab: undefined })],
      ["a sub frame", defaultBridgeSender({ frameId: 3 })],
    ])("should disconnect a port from %s at once, leaving the open port of the document alone", (_, sender) => {
      expect.assertions(3);
      const openPort = mockBridgePort();
      PasskeyBridgePortService.open(openPort);
      const refusedPort = mockBridgePort(sender);
      expect(PasskeyBridgePortService.open(refusedPort)).toBe(false);
      expect(refusedPort.disconnect).toHaveBeenCalledTimes(1);
      expect(openPort.disconnect).not.toHaveBeenCalled();
    });

    it("should tell the bridge of the port it replaces, then close that port", () => {
      expect.assertions(3);
      const previousPort = mockBridgePort();
      PasskeyBridgePortService.open(previousPort);
      PasskeyBridgePortService.open(mockBridgePort());
      expect(previousPort.postMessage).toHaveBeenCalledWith({ success: true, result: { action: "replaced" } });
      expect(previousPort.disconnect).toHaveBeenCalledTimes(1);
      expect(PasskeyBridgePortService.isOpen(previousPort)).toBe(false);
    });

    it("should still replace the port when the bridge already disconnected it", () => {
      expect.assertions(2);
      const previousPort = mockBridgePort();
      previousPort.postMessage.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      const newerPort = mockBridgePort();
      PasskeyBridgePortService.open(previousPort);
      PasskeyBridgePortService.open(newerPort);
      expect(previousPort.disconnect).toHaveBeenCalledTimes(1);
      expect(PasskeyBridgePortService.isOpen(newerPort)).toBe(true);
    });

    it("should still keep the newer port when the previous one throws on disconnect", () => {
      expect.assertions(1);
      const previousPort = mockBridgePort();
      previousPort.disconnect.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      const newerPort = mockBridgePort();
      PasskeyBridgePortService.open(previousPort);
      PasskeyBridgePortService.open(newerPort);
      PasskeyBridgePortService.open(mockBridgePort());
      expect(newerPort.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should keep the open ports of other tabs", () => {
      expect.assertions(1);
      const portOfTab7 = mockBridgePort(senderInTab(7));
      PasskeyBridgePortService.open(portOfTab7);
      PasskeyBridgePortService.open(mockBridgePort(senderInTab(8)));
      expect(portOfTab7.disconnect).not.toHaveBeenCalled();
    });

    it("should keep the open port of another document of the same tab", () => {
      expect.assertions(1);
      const port = mockBridgePort(defaultBridgeSender({ documentId: "document-1" }));
      PasskeyBridgePortService.open(port);
      PasskeyBridgePortService.open(mockBridgePort(defaultBridgeSender({ documentId: "document-2" })));
      expect(port.disconnect).not.toHaveBeenCalled();
    });

    it.each([
      ["tab", defaultBridgeSender()],
      ["document", defaultBridgeSender({ documentId: "document-1" })],
    ])("should close the open port of the same %s when a newer one connects", (_, sender) => {
      expect.assertions(1);
      const previousPort = mockBridgePort(sender);
      PasskeyBridgePortService.open(previousPort);
      PasskeyBridgePortService.open(mockBridgePort(sender));
      expect(previousPort.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should forget a port the bridge disconnected", () => {
      expect.assertions(2);
      const port = mockBridgePort();
      PasskeyBridgePortService.open(port);
      port.emitDisconnect();
      expect(PasskeyBridgePortService.isOpen(port)).toBe(false);
      PasskeyBridgePortService.open(mockBridgePort());
      expect(port.disconnect).not.toHaveBeenCalled();
    });
  });

  describe("PasskeyBridgePortService::onRequest", () => {
    it("should open the port and hand its first message to the handler", async () => {
      expect.assertions(2);
      const port = mockBridgePort();
      const handler = jest.fn();
      PasskeyBridgePortService.onRequest(port, handler);
      await port.emitMessage(defaultPasskeyRequestDto());
      expect(PasskeyBridgePortService.isOpen(port)).toBe(true);
      expect(handler).toHaveBeenCalledWith(defaultPasskeyRequestDto());
    });

    it("should not listen to a port from a prerendered document", () => {
      expect.assertions(2);
      const port = mockBridgePort(defaultBridgeSender({ documentLifecycle: "prerender" }));
      PasskeyBridgePortService.onRequest(port, jest.fn());
      expect(port.onMessage.addListener).not.toHaveBeenCalled();
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should ignore any message after the first one", async () => {
      expect.assertions(1);
      const port = mockBridgePort();
      const handler = jest.fn();
      PasskeyBridgePortService.onRequest(port, handler);
      await port.emitMessage(defaultPasskeyRequestDto());
      await port.emitMessage(defaultPasskeyRequestDto({ requestType: "create" }));
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("should ignore a second message sent before the first one is handled", async () => {
      expect.assertions(1);
      const port = mockBridgePort();
      const handler = jest.fn(() => new Promise((resolve) => setImmediate(resolve)));
      PasskeyBridgePortService.onRequest(port, handler);
      const firstMessage = port.emitMessage(defaultPasskeyRequestDto());
      const secondMessage = port.emitMessage(defaultPasskeyRequestDto({ requestType: "create" }));
      await Promise.all([firstMessage, secondMessage]);
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe("PasskeyBridgePortService::postAnswer", () => {
    it("should post the answer on the open port of the document, then close it", () => {
      expect.assertions(3);
      const port = mockBridgePort();
      PasskeyBridgePortService.replaceDocumentPort(port);
      PasskeyBridgePortService.postAnswer(port, PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
      expect(PasskeyBridgePortService.isOpen(port)).toBe(false);
    });

    it("should still close the port when the answer cannot be posted on it", () => {
      expect.assertions(1);
      const port = mockBridgePort();
      port.postMessage.mockImplementation(() => {
        throw new Error("Attempt to postMessage on disconnected port");
      });
      PasskeyBridgePortService.replaceDocumentPort(port);
      PasskeyBridgePortService.postAnswer(port, PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should not answer a port that is not the open one of its document", () => {
      expect.assertions(2);
      const port = mockBridgePort();
      PasskeyBridgePortService.replaceDocumentPort(port);
      PasskeyBridgePortService.replaceDocumentPort(mockBridgePort());
      PasskeyBridgePortService.postAnswer(port, PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.postMessage.mock.calls).toStrictEqual([[PASSKEY_REPLACED_ANSWER]]);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe("PasskeyBridgePortService::notify", () => {
    it("should post the message on the open port of the document and keep it open", () => {
      expect.assertions(3);
      const port = mockBridgePort();
      PasskeyBridgePortService.replaceDocumentPort(port);
      PasskeyBridgePortService.notify(port, PASSKEY_TAKEN_ANSWER);
      expect(port.postMessage).toHaveBeenCalledWith({ success: true, result: { action: "taken" } });
      expect(port.disconnect).not.toHaveBeenCalled();
      expect(PasskeyBridgePortService.isOpen(port)).toBe(true);
    });

    it("should not throw when the message cannot be posted", () => {
      expect.assertions(1);
      const port = mockBridgePort();
      port.postMessage.mockImplementation(() => {
        throw new Error("Attempt to postMessage on disconnected port");
      });
      PasskeyBridgePortService.replaceDocumentPort(port);
      expect(() => PasskeyBridgePortService.notify(port, PASSKEY_TAKEN_ANSWER)).not.toThrow();
    });

    it("should not post on a port that is not the open one of its document", () => {
      expect.assertions(1);
      const port = mockBridgePort();
      PasskeyBridgePortService.notify(port, PASSKEY_TAKEN_ANSWER);
      expect(port.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("PasskeyBridgePortService::disconnect", () => {
    it("should not throw when the port is already disconnected", () => {
      expect.assertions(1);
      const port = mockBridgePort();
      port.disconnect.mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });
      expect(() => PasskeyBridgePortService.disconnect(port)).not.toThrow();
    });
  });
});
