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
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import BrowserTabService from "../../service/ui/browserTab.service";
import GetTabPendingPasskeyRequestsController from "./getTabPendingPasskeyRequestsController";

describe("GetTabPendingPasskeyRequestsController", () => {
  const passkey = resourcePasskeyDto();
  const heldRequest = {
    requestId: "d57c10f5-639d-5160-9c81-8a0c6c4ec856",
    pendingRequest: {
      requestType: "get",
      preparedRequest: { rpId: "example.com" },
      passkeys: new ResourcesCollection([passkey]),
    },
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(PendingPasskeyRequestService, "findHeldInTab").mockReturnValue([heldRequest]);
  });

  describe("::exec", () => {
    it("should give the requests the tab QuickAccess was opened for holds, with the passkeys each offers", async () => {
      expect.assertions(3);
      jest.spyOn(BrowserTabService, "getById").mockResolvedValue({ id: 7 });
      const result = await new GetTabPendingPasskeyRequestsController({}, "request-id").exec("7");
      expect(BrowserTabService.getById).toHaveBeenCalledWith("7");
      expect(PendingPasskeyRequestService.findHeldInTab).toHaveBeenCalledWith(7);
      expect(result).toStrictEqual([
        { id: "d57c10f5-639d-5160-9c81-8a0c6c4ec856", rp_id: "example.com", passkey_ids: [passkey.id] },
      ]);
    });

    it("should read the active tab when QuickAccess was not opened for a tab", async () => {
      expect.assertions(1);
      jest.spyOn(BrowserTabService, "getCurrent").mockResolvedValue({ id: 9 });
      await new GetTabPendingPasskeyRequestsController({}, "request-id").exec();
      expect(PendingPasskeyRequestService.findHeldInTab).toHaveBeenCalledWith(9);
    });

    it("should give no request when there is no active tab", async () => {
      expect.assertions(1);
      jest.spyOn(BrowserTabService, "getCurrent").mockResolvedValue(undefined);
      await expect(new GetTabPendingPasskeyRequestsController({}, "request-id").exec()).resolves.toStrictEqual([]);
    });
  });
});
