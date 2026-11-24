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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasswordDraftsCollection from "../../model/entity/passwordDraft/passwordDraftsCollection";
import { defaultPasswordDraftDto } from "../../model/entity/passwordDraft/passwordDraftEntity.test.data";

describe("PasswordDraftsSessionStorageService", () => {
  const account = new AccountEntity(defaultAccountDto());
  let storage;

  beforeEach(async () => {
    await browser.storage.session.clear();
    storage = new PasswordDraftsSessionStorageService(account);
  });

  describe("PasswordDraftsSessionStorageService::constructor", () => {
    it("throws if the account is not an AccountEntity", () => {
      expect.assertions(1);
      expect(() => new PasswordDraftsSessionStorageService({})).toThrow(TypeError);
    });

    it("stores the password drafts under the account key", async () => {
      expect.assertions(1);
      await storage.set(new PasswordDraftsCollection([defaultPasswordDraftDto()]));
      const storageData = await browser.storage.session.get(`password_drafts-${account.id}`);
      expect(storageData[`password_drafts-${account.id}`]).toHaveLength(1);
    });
  });

  describe("PasswordDraftsSessionStorageService::get", () => {
    it("returns an empty collection when nothing is stored", async () => {
      expect.assertions(2);
      const passwordDrafts = await storage.get();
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
      await storage.set(passwordDrafts1);
      expect(await storage.get()).toEqual(passwordDrafts1);
      await storage.set(passwordDrafts2);
      expect(await storage.get()).toEqual(passwordDrafts2);
    });

    it("throws if the password drafts are not a PasswordDraftsCollection", async () => {
      expect.assertions(2);
      await expect(storage.set([defaultPasswordDraftDto()])).rejects.toThrow(
        "The password drafts are not a PasswordDraftsCollection, storage has not been set",
      );
      expect(await storage.get()).toHaveLength(0);
    });
  });

  describe("PasswordDraftsSessionStorageService::flush", () => {
    it("removes the stored password drafts of all the accounts", async () => {
      expect.assertions(2);
      const otherStorage = new PasswordDraftsSessionStorageService(
        new AccountEntity(defaultAccountDto({ user_id: crypto.randomUUID() })),
      );
      await storage.set(new PasswordDraftsCollection([defaultPasswordDraftDto()]));
      await otherStorage.set(new PasswordDraftsCollection([defaultPasswordDraftDto()]));
      await PasswordDraftsSessionStorageService.flush();
      expect(await storage.get()).toHaveLength(0);
      expect(await otherStorage.get()).toHaveLength(0);
    });
  });
});
