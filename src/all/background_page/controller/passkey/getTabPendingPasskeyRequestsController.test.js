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
import GetTabPendingPasskeyRequestsService from "../../service/passkey/getTabPendingPasskeyRequestsService";
import GetTabPendingPasskeyRequestsController from "./getTabPendingPasskeyRequestsController";

describe("GetTabPendingPasskeyRequestsController", () => {
  const heldRequests = [{ id: "d57c10f5-639d-5160-9c81-8a0c6c4ec856", rp_id: "example.com", passkey_ids: [] }];
  let worker;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(GetTabPendingPasskeyRequestsService.prototype, "get").mockResolvedValue(heldRequests);
  });

  describe("::exec", () => {
    it.each([
      ["the tab QuickAccess was opened for", "7"],
      ["the active tab", undefined],
    ])("should give the requests %s holds, through the service", async (_, tabId) => {
      expect.assertions(2);
      const result = await new GetTabPendingPasskeyRequestsController(worker, "request-id").exec(tabId);
      expect(GetTabPendingPasskeyRequestsService.prototype.get).toHaveBeenCalledWith(tabId);
      expect(result).toBe(heldRequests);
    });
  });

  describe("::_exec", () => {
    it("should give QuickAccess the requests", async () => {
      expect.assertions(1);
      await new GetTabPendingPasskeyRequestsController(worker, "request-id")._exec("7");
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "SUCCESS", heldRequests);
    });

    it("should tell QuickAccess when the tab cannot be read", async () => {
      expect.assertions(1);
      const error = new Error("The given parameter is not a valid number");
      GetTabPendingPasskeyRequestsService.prototype.get.mockRejectedValue(error);
      await new GetTabPendingPasskeyRequestsController(worker, "request-id")._exec("not-a-tab");
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "ERROR", error);
    });
  });
});
