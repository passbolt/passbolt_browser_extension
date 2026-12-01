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
import MockPort from "passbolt-styleguide/src/react-extension/test/mock/MockPort";
import RequestInQuickAccessService from "./requestInQuickAccessService";
import { QuickAccessService } from "./quickAccess.service";
import WorkerService from "../worker/workerService";
import UserAbortsOperationError from "../../error/userAbortsOperationError";

jest.mock("./quickAccess.service");

describe("RequestInQuickAccessService", () => {
  let port;

  const waitForOpen = () => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(() => {
    jest.clearAllMocks();
    port = new MockPort();
    port._port = {
      onDisconnect: { addListener: (callback) => port.addRequestListener("disconnect", callback) },
    };
    jest.spyOn(WorkerService, "waitExists").mockResolvedValue();
    jest.spyOn(WorkerService, "get").mockResolvedValue({ port });
    QuickAccessService.isAttachedModeAvailable.mockReturnValue(false);
    QuickAccessService.openInDetachedMode.mockResolvedValue({ tabs: [{ id: 3 }] });
  });

  describe("::request", () => {
    it("opens a detached QuickAccess on the feature and resolves with its answer", async () => {
      expect.assertions(3);
      const promise = RequestInQuickAccessService.request("request-passphrase", [
        { name: "passkeyPurpose", value: "verify" },
      ]);
      await waitForOpen();
      const [queryParameters] = QuickAccessService.openInDetachedMode.mock.calls[0];
      port.emitListener[queryParameters[1].value]("SUCCESS", { passphrase: "passphrase", rememberMe: false });

      await expect(promise).resolves.toEqual({ passphrase: "passphrase", rememberMe: false });
      expect(queryParameters).toStrictEqual([
        { name: "feature", value: "request-passphrase" },
        { name: "requestId", value: expect.any(String) },
        { name: "passkeyPurpose", value: "verify" },
      ]);
      expect(WorkerService.get).toHaveBeenCalledWith("QuickAccess", 3);
    });

    it("opens the attached QuickAccess where available", async () => {
      expect.assertions(2);
      QuickAccessService.isAttachedModeAvailable.mockReturnValue(true);
      QuickAccessService.open.mockResolvedValue("worker-id");
      QuickAccessService.waitForPort.mockResolvedValue(port);

      const promise = RequestInQuickAccessService.request("request-passphrase");
      await waitForOpen();
      const [queryParameters] = QuickAccessService.open.mock.calls[0];
      port.emitListener[queryParameters[1].value]("SUCCESS", { passphrase: "passphrase" });

      await expect(promise).resolves.toEqual({ passphrase: "passphrase" });
      expect(QuickAccessService.waitForPort).toHaveBeenCalledWith("worker-id");
    });

    it("rejects with the answer QuickAccess sends as an error", async () => {
      expect.assertions(1);
      const error = new Error("Something went wrong");
      const promise = RequestInQuickAccessService.request("request-passphrase");
      await waitForOpen();
      const [queryParameters] = QuickAccessService.openInDetachedMode.mock.calls[0];
      port.emitListener[queryParameters[1].value]("ERROR", error);

      await expect(promise).rejects.toBe(error);
    });

    it("rejects with a UserAbortsOperationError when the user closes QuickAccess", async () => {
      expect.assertions(1);
      const promise = RequestInQuickAccessService.request("request-passphrase");
      await waitForOpen();
      port.request("disconnect");

      await expect(promise).rejects.toThrow(UserAbortsOperationError);
    });
  });

  describe("::onClose", () => {
    it("calls back when QuickAccess closes", async () => {
      expect.assertions(1);
      const callback = jest.fn();
      RequestInQuickAccessService.onClose(port, callback);
      await port.request("disconnect");

      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe("::emit", () => {
    it("sends the event to QuickAccess", () => {
      expect.assertions(1);
      jest.spyOn(port, "emit");
      RequestInQuickAccessService.emit(port, "passbolt.passkey.request-ended");

      expect(port.emit).toHaveBeenCalledWith("passbolt.passkey.request-ended");
    });

    it("does not throw when QuickAccess is already closed", () => {
      expect.assertions(1);
      jest.spyOn(port, "emit").mockImplementation(() => {
        throw new Error("Attempting to use a disconnected port object");
      });

      expect(() => RequestInQuickAccessService.emit(port, "passbolt.passkey.request-ended")).not.toThrow();
    });
  });
});
