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

import MetadataKeyOPFSStorage, { OFFLINE_METADATA_KEYS_OPFS_STORAGE_KEY } from "../opfsStorage/metadataKeyOPFSStorage";
import OfflineResourcesOPFSStorage, {
  OFFLINE_RESOURCES_OPFS_STORAGE_KEY,
} from "../opfsStorage/offlineResourcesOPFSStorage";
import OfflineSecretsOPFSStorage, { OFFLINE_SECRETS_OPFS_STORAGE_KEY } from "../opfsStorage/offlineSecretsOPFSStorage";

const OFFLINE_OPFS_STORAGE_KEYS = [
  OFFLINE_METADATA_KEYS_OPFS_STORAGE_KEY,
  OFFLINE_RESOURCES_OPFS_STORAGE_KEY,
  OFFLINE_SECRETS_OPFS_STORAGE_KEY,
];

/**
 * Flush the offline OPFS storages of every account ever installed on the browser profile.
 */
export default class FlushAllOfflineOPFSStoreService {
  /**
   * Remove all the offline OPFS storage files and reset their runtime cached data.
   * Log error if any
   * @returns {Promise<void>}
   */
  static async exec() {
    try {
      const root = await navigator.storage.getDirectory();
      const filenames = [];
      for await (const filename of root.keys()) {
        if (OFFLINE_OPFS_STORAGE_KEYS.some((key) => filename.startsWith(`${key}-`))) {
          filenames.push(filename);
        }
      }
      const results = await Promise.allSettled(filenames.map((filename) => root.removeEntry(filename)));
      results.forEach((result) => {
        if (result.status === "rejected") {
          console.error(result.reason);
        }
      });
    } catch (error) {
      console.error(error);
    }

    MetadataKeyOPFSStorage._runtimeCachedData = {};
    OfflineResourcesOPFSStorage._runtimeCachedData = {};
    OfflineSecretsOPFSStorage._runtimeCachedData = {};
  }
}
