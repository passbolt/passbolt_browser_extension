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
import RemovePasswordDraftController from "./removePasswordDraftController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { readWorker } from "../../model/entity/worker/workerEntity.test.data";
import PasswordDraftsSessionStorageService from "../../service/sessionStorage/passwordDraftsSessionStorageService";
import PasswordDraftsCollection from "../../model/entity/passwordDraft/passwordDraftsCollection";
import { defaultPasswordDraftDto } from "../../model/entity/passwordDraft/passwordDraftEntity.test.data";

describe("RemovePasswordDraftController", () => {
  let controller;

  beforeEach(async () => {
    await browser.storage.session.clear();
    controller = new RemovePasswordDraftController(readWorker(), null, new AccountEntity(defaultAccountDto()));
  });

  describe("RemovePasswordDraftController::exec", () => {
    it("Should remove the password draft and keep the others", async () => {
      expect.assertions(1);
      const removedDto = defaultPasswordDraftDto({ uri: "https://removed.com/" });
      const keptDto = defaultPasswordDraftDto({ uri: "https://kept.com/" });
      await new PasswordDraftsSessionStorageService(new AccountEntity(defaultAccountDto())).set(
        new PasswordDraftsCollection([removedDto, keptDto]),
      );

      await controller.exec(removedDto.id);

      const passwordDrafts = await new PasswordDraftsSessionStorageService(
        new AccountEntity(defaultAccountDto()),
      ).get();
      expect(passwordDrafts.toDto()).toEqual([keptDto]);
    });

    it("Should not fail if the password draft does not exist", async () => {
      expect.assertions(1);
      await expect(controller.exec("3f2f1a8e-5d3c-4b7a-9c1e-2a6b8d0e4f11")).resolves.not.toThrow();
    });
  });
});
