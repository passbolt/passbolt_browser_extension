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
 * @since         5.19.0
 */
import GetLegacyUserSettingsController from "./getLegacyUserSettingsController";
import GetLegacyUserSettingsService from "../../service/account/getLegacyUserSettingsService";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("GetLegacyUserSettingsController", () => {
  const account = new AccountEntity(defaultAccountDto());

  describe("::exec", () => {
    it("Should return the user settings of the active account.", async () => {
      expect.assertions(2);
      await AccountLocalStorage.addActiveAccount(account);
      jest.spyOn(GetLegacyUserSettingsService, "get");
      const controller = new GetLegacyUserSettingsController(null, null);

      const userSettings = await controller.exec();

      expect(GetLegacyUserSettingsService.get).toHaveBeenCalledTimes(1);
      expect(userSettings["user.settings.trustedDomain"]).toEqual(account.domain);
    });
  });

  describe("::_exec", () => {
    it("Should emit the user settings on success.", async () => {
      expect.assertions(1);
      await AccountLocalStorage.addActiveAccount(account);
      const worker = { port: { emit: jest.fn() } };
      const controller = new GetLegacyUserSettingsController(worker, "requestId");

      await controller._exec();

      expect(worker.port.emit).toHaveBeenCalledWith(
        "requestId",
        "SUCCESS",
        expect.objectContaining({ "user.settings.trustedDomain": account.domain }),
      );
    });

    it("Should emit an error if the user settings cannot be retrieved.", async () => {
      expect.assertions(1);
      const error = new Error("No account");
      jest.spyOn(GetLegacyUserSettingsService, "get").mockImplementation(() => Promise.reject(error));
      jest.spyOn(console, "error").mockImplementation(() => {});
      const worker = { port: { emit: jest.fn() } };
      const controller = new GetLegacyUserSettingsController(worker, "requestId");

      await controller._exec();

      expect(worker.port.emit).toHaveBeenCalledWith("requestId", "ERROR", error);
    });
  });
});
