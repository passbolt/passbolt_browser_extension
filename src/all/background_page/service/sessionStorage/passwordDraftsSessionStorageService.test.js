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
import PasswordDraftsSessionStorageService from "./passwordDraftsSessionStorageService";
import PasswordDraftsCollection from "../../model/entity/passwordDraft/passwordDraftsCollection";
import { defaultPasswordDraftDto } from "../../model/entity/passwordDraft/passwordDraftEntity.test.data";

describe("PasswordDraftsSessionStorageService", () => {
  beforeEach(async () => {
    await browser.storage.session.clear();
  });

  describe("PasswordDraftsSessionStorageService::get", () => {
    it("returns an empty collection when nothing is stored", async () => {
      expect.assertions(2);
      const passwordDrafts = await PasswordDraftsSessionStorageService.get();
      expect(passwordDrafts).toBeInstanceOf(PasswordDraftsCollection);
      expect(passwordDrafts).toHaveLength(0);
    });
  });

  describe("PasswordDraftsSessionStorageService::set", () => {
    it("stores the password drafts and replaces the stored ones", async () => {
      expect.assertions(2);
      const passwordDrafts1 = new PasswordDraftsCollection([defaultPasswordDraftDto()]);
      const passwordDrafts2 = new PasswordDraftsCollection([
        defaultPasswordDraftDto({ uri: "https://signup.example.com/join" }),
      ]);
      await PasswordDraftsSessionStorageService.set(passwordDrafts1);
      expect(await PasswordDraftsSessionStorageService.get()).toEqual(passwordDrafts1);
      await PasswordDraftsSessionStorageService.set(passwordDrafts2);
      expect(await PasswordDraftsSessionStorageService.get()).toEqual(passwordDrafts2);
    });

    it("throws if the password drafts are not a PasswordDraftsCollection", async () => {
      expect.assertions(2);
      await expect(PasswordDraftsSessionStorageService.set([defaultPasswordDraftDto()])).rejects.toThrow(
        "The password drafts are not a PasswordDraftsCollection, storage has not been set",
      );
      expect(await PasswordDraftsSessionStorageService.get()).toHaveLength(0);
    });
  });

  describe("PasswordDraftsSessionStorageService::flush", () => {
    it("removes the stored password drafts", async () => {
      expect.assertions(1);
      await PasswordDraftsSessionStorageService.set(new PasswordDraftsCollection([defaultPasswordDraftDto()]));
      await PasswordDraftsSessionStorageService.flush();
      expect(await PasswordDraftsSessionStorageService.get()).toHaveLength(0);
    });
  });
});
