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
import GetPendingPasskeyRequestService from "../../service/passkey/getPendingPasskeyRequestService";
import GetPendingPasskeyRequestController from "./getPendingPasskeyRequestController";

describe("GetPendingPasskeyRequestController", () => {
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const shownRequest = { rp_id: "example.com", passkeys: [] };
  let worker;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(GetPendingPasskeyRequestService.prototype, "get").mockReturnValue(shownRequest);
  });

  describe("::exec", () => {
    it("should give what QuickAccess shows of the request, through the service", async () => {
      expect.assertions(2);
      const result = await new GetPendingPasskeyRequestController(worker, "request-id").exec(pendingRequestId);
      expect(GetPendingPasskeyRequestService.prototype.get).toHaveBeenCalledWith(pendingRequestId);
      expect(result).toBe(shownRequest);
    });

    it("should refuse a request id that is not a uuid", async () => {
      expect.assertions(2);
      await expect(new GetPendingPasskeyRequestController(worker, "request-id").exec("not-a-uuid")).rejects.toThrow(
        "The given parameter is not a valid UUID",
      );
      expect(GetPendingPasskeyRequestService.prototype.get).not.toHaveBeenCalled();
    });
  });

  describe("::_exec", () => {
    it("should give QuickAccess the request", async () => {
      expect.assertions(1);
      await new GetPendingPasskeyRequestController(worker, "request-id")._exec(pendingRequestId);
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "SUCCESS", shownRequest);
    });

    it("should tell QuickAccess when the request is no longer pending", async () => {
      expect.assertions(1);
      const error = new Error("The passkey request is no longer pending.");
      GetPendingPasskeyRequestService.prototype.get.mockImplementation(() => {
        throw error;
      });
      await new GetPendingPasskeyRequestController(worker, "request-id")._exec(pendingRequestId);
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "ERROR", error);
    });
  });
});
