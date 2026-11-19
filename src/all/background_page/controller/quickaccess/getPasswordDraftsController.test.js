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
import GetPasswordDraftsController from "./getPasswordDraftsController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { readWorker } from "../../model/entity/worker/workerEntity.test.data";
import PasswordDraftsSessionStorageService from "../../service/sessionStorage/passwordDraftsSessionStorageService";
import PasswordDraftsCollection from "../../model/entity/passwordDraft/passwordDraftsCollection";
import { defaultPasswordDraftDto } from "../../model/entity/passwordDraft/passwordDraftEntity.test.data";

describe("GetPasswordDraftsController", () => {
  let controller;

  beforeEach(async () => {
    await browser.storage.session.clear();
    controller = new GetPasswordDraftsController(readWorker(), null, new AccountEntity(defaultAccountDto()));
  });

  describe("GetPasswordDraftsController::exec", () => {
    it("Should return an empty list when there is no password draft", async () => {
      expect.assertions(1);
      expect(await controller.exec()).toEqual([]);
    });

    it("Should return all the password drafts in the stored order, without their password", async () => {
      expect.assertions(1);
      const recentDto = defaultPasswordDraftDto({ uri: "https://recent.com/", username: "ada@passbolt.com" });
      const olderDto = defaultPasswordDraftDto({ uri: "https://older.com/" });
      await new PasswordDraftsSessionStorageService(new AccountEntity(defaultAccountDto())).set(
        new PasswordDraftsCollection([recentDto, olderDto]),
      );

      const result = await controller.exec();

      expect(result).toEqual([
        { id: recentDto.id, name: recentDto.name, uri: "https://recent.com/", username: "ada@passbolt.com" },
        { id: olderDto.id, name: olderDto.name, uri: "https://older.com/", username: "" },
      ]);
    });
  });
});
