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
import { v4 as uuidv4 } from "uuid";
import FlushAllOfflineOPFSStoreService from "./flushAllOfflineOPFSStoreService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import MetadataKeyOPFSStorage from "../opfsStorage/metadataKeyOPFSStorage";
import OfflineResourcesOPFSStorage from "../opfsStorage/offlineResourcesOPFSStorage";
import OfflineSecretsOPFSStorage from "../opfsStorage/offlineSecretsOPFSStorage";

/**
 * List the filenames present in the OPFS root.
 * @returns {Promise<Array<string>>}
 */
const listOPFSFilenames = async () => {
  const root = await navigator.storage.getDirectory();
  const filenames = [];
  for await (const filename of root.keys()) {
    filenames.push(filename);
  }
  return filenames;
};

describe("FlushAllOfflineOPFSStoreService", () => {
  let root;

  beforeEach(async () => {
    root = await navigator.storage.getDirectory();
    for (const filename of await listOPFSFilenames()) {
      await root.removeEntry(filename);
    }
  });

  describe("::exec", () => {
    it("removes the offline storages of all accounts, whatever their account id.", async () => {
      expect.assertions(1);
      const accounts = [
        new AccountEntity(defaultAccountDto()),
        new AccountEntity(defaultAccountDto({ domain: "https://other.passbolt.local", user_id: uuidv4() })),
      ];
      for (const account of accounts) {
        await root.getFileHandle(new MetadataKeyOPFSStorage(account).storageKey, { create: true });
        await root.getFileHandle(new OfflineResourcesOPFSStorage(account).storageKey, { create: true });
        await root.getFileHandle(new OfflineSecretsOPFSStorage(account).storageKey, { create: true });
      }

      await FlushAllOfflineOPFSStoreService.exec();

      expect(await listOPFSFilenames()).toEqual([]);
    });

    it("keeps the OPFS files that are not offline storages.", async () => {
      expect.assertions(1);
      await root.getFileHandle("resources_offline", { create: true });
      await root.getFileHandle("other-file", { create: true });

      await FlushAllOfflineOPFSStoreService.exec();

      expect(await listOPFSFilenames()).toEqual(["resources_offline", "other-file"]);
    });

    it("resets the runtime cached data of the offline storages.", async () => {
      expect.assertions(3);
      const account = new AccountEntity(defaultAccountDto());
      MetadataKeyOPFSStorage._runtimeCachedData[account.id] = [];
      OfflineResourcesOPFSStorage._runtimeCachedData[account.id] = [];
      OfflineSecretsOPFSStorage._runtimeCachedData[account.id] = [];

      await FlushAllOfflineOPFSStoreService.exec();

      expect(MetadataKeyOPFSStorage._runtimeCachedData).toEqual({});
      expect(OfflineResourcesOPFSStorage._runtimeCachedData).toEqual({});
      expect(OfflineSecretsOPFSStorage._runtimeCachedData).toEqual({});
    });

    it("does not throw if a file cannot be removed.", async () => {
      expect.assertions(2);
      const account = new AccountEntity(defaultAccountDto());
      await root.getFileHandle(new OfflineResourcesOPFSStorage(account).storageKey, { create: true });
      const error = new Error("Cannot remove");
      jest.spyOn(root, "removeEntry").mockRejectedValueOnce(error);
      jest.spyOn(console, "error").mockImplementation(() => {});

      await expect(FlushAllOfflineOPFSStoreService.exec()).resolves.toBeUndefined();
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });
});
