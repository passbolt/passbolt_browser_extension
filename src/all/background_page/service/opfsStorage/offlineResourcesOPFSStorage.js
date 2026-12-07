/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) Passbolt SARL (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         5.13.0
 */
import Log from "../../model/log";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import ResourceEntity from "../../model/entity/resource/resourceEntity";
import { assertType } from "../../utils/assertions";
import { assertArrayUUID, assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import AccountEntity from "../../model/entity/account/accountEntity";
import OPFSJSONStore from "./OPFSJsonStore";
import FavoriteEntity from "../../model/entity/favorite/favoriteEntity";
import TagEntity from "../../model/entity/tag/tagEntity";
import TagsCollection from "../../model/entity/tag/tagsCollection";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";

export const OFFLINE_RESOURCES_OPFS_STORAGE_KEY = "resources_offline";

class OfflineResourcesOPFSStorage {
  /**
   * Runtime cached data.
   * @key {Object} Key: account_id, value: cached data as dto.
   * @private
   */
  static _runtimeCachedData = {};

  /**
   * Constructor
   * @param account the user account
   */
  constructor(account) {
    if (!account || !(account instanceof AccountEntity)) {
      throw new TypeError("Parameter `account` should be of key AccountEntity.");
    }
    this.account = account;
    this.storageKey = this.getStorageKey(account);
    this.opfsStorage = new OPFSJSONStore(this.storageKey);
  }

  /**
   * Get the storage key.
   * @param {AbstractAccountEntity} account The account to get the key for.
   * @returns {string}
   * @throws {Error} If it cannot retrieve account id.
   */
  getStorageKey(account) {
    return `${OFFLINE_RESOURCES_OPFS_STORAGE_KEY}-${account.id}`;
  }

  /**
   * Flush offline resources from OPFS storage and runtime cached data.
   * @return {Promise<void>}
   */
  async flush() {
    Log.write({ level: "debug", message: "OfflineResourcesOPFSStorage flushed" });
    await this.opfsStorage.destroy();
    delete OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id];
  }

  /**
   * Get the offline resources from the OPFS storage and verify their signature with the user public key.
   * @return {Promise<object|undefined>}
   */
  async getAndVerify() {
    if (!OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id]) {
      const publicKey = await OpenpgpAssertion.readKeyOrFail(this.account.userPublicArmoredKey);
      const data = await this.opfsStorage.getAndVerify(this.storageKey, [publicKey]);
      if (!data) {
        return;
      }
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = data;
    }

    return OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id];
  }

  /**
   * Set the offline resources in the OPFS storage.
   * @param {ResourcesCollection} resourcesCollection The resource to insert in the OPFS storage.
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @return {Promise<void>}
   * @throws {TypeError} If parameter settings is not of key ResourcesCollection.
   */
  async set(resourcesCollection, passphrase = null) {
    assertType(
      resourcesCollection,
      ResourcesCollection,
      "The `resourcesCollection` parameter should be of type ResourcesCollection",
    );
    await navigator.locks.request(this.storageKey, async () => {
      const resources = [];
      resourcesCollection.items.forEach((resourceEntity) => {
        OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
        resources.push(resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN));
      });
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Sign and set the OPFS storage.
   * @param {string} key The key to store in the OPFS storage.
   * @param {object} data The data to store in the OPFS storage.
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   * @throws {UserPassphraseRequiredError} If no passphrase is given nor stored in session.
   * @private
   */
  async _setOPFSStorage(key, data, passphrase = null) {
    passphrase = passphrase || (await PassphraseStorageService.getOrFail());
    const privateKey = await DecryptPrivateKeyService.decryptArmoredKey(this.account.userPrivateArmoredKey, passphrase);
    await this.opfsStorage.signAndSet(key, data, [privateKey]);
  }

  /**
   * Get an offline resource from the OPFS storage by id
   *
   * @param {string} id The resource id
   * @return {Promise<object>} resource dto object
   */
  async getOfflineResourceById(id) {
    const resources = await this.getAndVerify();
    return resources?.find((item) => item.id === id);
  }

  /**
   * Get offline resources from the OPFS storage by ids
   *
   * @param {Array<string>} ids The resource ids
   * @return {Promise<Array<object>>} resource dto object
   */
  async getOfflineResourcesByIds(ids) {
    const resources = await this.getAndVerify();
    return resources?.filter((item) => ids.includes(item.id));
  }

  /**
   * Add an offline resource in the OPFS storage
   * @param {ResourceEntity} resourceEntity
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   */
  async addResource(resourceEntity, passphrase = null) {
    OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      resources.push(resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN));
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Add multiple offline resources to the OPFS storage
   * @param {ResourcesCollection} resources The offline resources to add to the storage.
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   */
  async addResources(resources, passphrase = null) {
    assertType(resources, ResourcesCollection, "The `resources` parameter should be of type ResourcesCollection");
    await navigator.locks.request(this.storageKey, async () => {
      const storedResources = (await this.getAndVerify()) || [];
      resources.items.forEach((resourceEntity) => {
        OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
        storedResources.push(resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN));
      });
      await this._setOPFSStorage(this.storageKey, storedResources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = storedResources;
    });
  }

  /**
   * Update a resource in the OPFS storage.
   * @param {ResourceEntity} resourceEntity The offline resource to update
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @throws {Error} if the resource does not exist in the OPFS storage
   */
  async updateResource(resourceEntity, passphrase = null) {
    OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      const resourceIndex = resources.findIndex((item) => item.id === resourceEntity.id);
      if (resourceIndex === -1) {
        throw new Error("The offline resource could not be found in the OPFS storage");
      }
      resources[resourceIndex] = resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN);
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Update a resource favorite in the OPFS storage.
   * @param {string} resourceId The resource id
   * @param {FavoriteEntity} favoriteEntity The favorite entity
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @throws {Error} if the offline resource does not exist in the OPFS storage
   */
  async updateResourceFavorite(resourceId, favoriteEntity, passphrase = null) {
    assertUuid(resourceId, "The parameter resourceId should be a UUID.");
    if (favoriteEntity) {
      assertType(favoriteEntity, FavoriteEntity, "The `favoriteEntity` parameter should be of type FavoriteEntity");
    }
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      const resourceIndex = resources.findIndex((item) => item.id === resourceId);
      if (resourceIndex === -1) {
        throw new Error("The offline resource could not be found in the OPFS storage");
      }
      resources[resourceIndex].favorite = favoriteEntity ? favoriteEntity.toDto() : null;
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Update the tags of a resource in the OPFS storage.
   * Does nothing if the resource is not cached offline.
   * @param {string} resourceId The resource id
   * @param {TagsCollection} tagsCollection The tags collection replacing the resource ones
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   */
  async updateResourceTags(resourceId, tagsCollection, passphrase = null) {
    assertUuid(resourceId, "The parameter resourceId should be a UUID.");
    assertType(tagsCollection, TagsCollection, "The `tagsCollection` parameter should be of type TagsCollection");
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      const resourceIndex = resources.findIndex((item) => item.id === resourceId);
      if (resourceIndex === -1) {
        return;
      }
      resources[resourceIndex].tags = tagsCollection.toDto();
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Update the tags of multiple resources in the OPFS storage.
   * Resources that are not cached offline are ignored.
   * @param {ResourcesCollection} resourcesCollection The resources carrying the tags collections to apply
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   */
  async updateResourcesTags(resourcesCollection, passphrase = null) {
    assertType(
      resourcesCollection,
      ResourcesCollection,
      "The `resourcesCollection` parameter should be of type ResourcesCollection",
    );
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      let updated = false;
      resourcesCollection.items.forEach((resourceEntity) => {
        const resourceIndex = resources.findIndex((item) => item.id === resourceEntity.id);
        if (resourceIndex === -1) {
          return;
        }
        resources[resourceIndex].tags = resourceEntity.tags?.toDto() || [];
        updated = true;
      });
      if (!updated) {
        return;
      }
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Replace a tag in every offline resource holding it.
   * @param {string} tagId The id of the tag to replace
   * @param {TagEntity} tagEntity The replacement tag
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   */
  async replaceTag(tagId, tagEntity, passphrase = null) {
    assertUuid(tagId, "The parameter tagId should be a UUID.");
    assertType(tagEntity, TagEntity, "The `tagEntity` parameter should be of type TagEntity");
    const tagDto = tagEntity.toDto();
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      let updated = false;
      resources.forEach((resource) => {
        const tagIndex = resource.tags?.findIndex((tag) => tag.id === tagId) ?? -1;
        if (tagIndex === -1) {
          return;
        }
        resource.tags[tagIndex] = tagDto;
        updated = true;
      });
      if (!updated) {
        return;
      }
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Remove a tag from every offline resource holding it.
   * @param {string} tagId The id of the tag to remove
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   */
  async removeTagById(tagId, passphrase = null) {
    assertUuid(tagId, "The parameter tagId should be a UUID.");
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      let updated = false;
      resources.forEach((resource) => {
        const tagIndex = resource.tags?.findIndex((tag) => tag.id === tagId) ?? -1;
        if (tagIndex === -1) {
          return;
        }
        resource.tags.splice(tagIndex, 1);
        updated = true;
      });
      if (!updated) {
        return;
      }
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Update an offline resource collection in the OPFS storage.
   * @param {ResourcesCollection} resourcesCollection The offline resources to update
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @throws {Error} if the resource does not exist in the OPFS storage
   */
  async updateResourcesCollection(resourcesCollection, passphrase = null) {
    assertType(
      resourcesCollection,
      ResourcesCollection,
      "The parameter resourcesEntities should be of ResourcesCollection type.",
    );
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      resourcesCollection.items.forEach((resourceEntity) => {
        OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
        const resourceIndex = resources.findIndex((item) => item.id === resourceEntity.id);
        if (resourceIndex === -1) {
          throw new Error("The resource could not be found in the OPFS storage");
        }
        resources[resourceIndex] = resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN);
      });
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Add or replace an offline resource collection in the OPFS storage.
   * @param {ResourcesCollection} resourcesCollection The offline resources to update
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @throws {Error} if parameter resourcesCollection is not of ResourcesCollection type
   */
  async addOrReplaceResourcesCollection(resourcesCollection, passphrase = null) {
    assertType(
      resourcesCollection,
      ResourcesCollection,
      "The parameter resourcesEntities should be of ResourcesCollection type.",
    );
    await navigator.locks.request(this.storageKey, async () => {
      // Work on a copy: a failed write must leave the cached list untouched.
      const resources = [...((await this.getAndVerify()) || [])];
      resourcesCollection.items.forEach((resourceEntity) => {
        OfflineResourcesOPFSStorage.assertEntityBeforeSave(resourceEntity);
        const resourceIndex = resources.findIndex((item) => item.id === resourceEntity.id);
        if (resourceIndex === -1) {
          resources.push(resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN));
        } else {
          resources[resourceIndex] = resourceEntity.toDto(OfflineResourcesOPFSStorage.DEFAULT_CONTAIN);
        }
      });
      await this._setOPFSStorage(this.storageKey, resources, passphrase);
      OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
    });
  }

  /**
   * Delete an offline resource in the OPFS storage by id.
   * @param {string} resourceId The resource id
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   */
  async delete(resourceId, passphrase = null) {
    assertUuid(resourceId, "The parameter resourceId should be a UUID.");
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      if (resources.length > 0) {
        const resourceIndex = resources.findIndex((item) => item.id === resourceId);
        if (resourceIndex !== -1) {
          resources.splice(resourceIndex, 1);
        }
        await this._setOPFSStorage(this.storageKey, resources, passphrase);
        OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = resources;
      }
    });
  }

  /**
   * Delete multiple offline resources in OPFS storage by Id
   * @param {Array<string>} resourceIds
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   */
  async deleteResources(resourceIds, passphrase = null) {
    assertArrayUUID(resourceIds);
    await navigator.locks.request(this.storageKey, async () => {
      const resources = (await this.getAndVerify()) || [];
      if (resources.length > 0 && resourceIds.length > 0) {
        const setOfResourceIds = new Set(resourceIds);

        const filteredResources = resources.filter((resource) => !setOfResourceIds.has(resource.id));

        await this._setOPFSStorage(this.storageKey, filteredResources, passphrase);
        OfflineResourcesOPFSStorage._runtimeCachedData[this.account.id] = filteredResources;
      }
    });
  }

  /*
   * =================================================
   * Static methods
   * =================================================
   */
  /**
   * OfflineResourcesOPFSStorage.DEFAULT_CONTAIN
   * Warning: To be used for entity serialization not service API contain!
   *
   * @returns {Object}
   * @private
   */
  static get DEFAULT_CONTAIN() {
    return { permission: true, favorite: true, tag: true, offline: true };
  }

  /**
   * Make sure the entity meet some minimal requirements before being stored
   *
   * @param {ResourceEntity} resourceEntity
   * @throw {TypeError} if requirements are not met
   * @private
   */
  static assertEntityBeforeSave(resourceEntity) {
    if (!resourceEntity) {
      throw new TypeError("OfflineResourcesOPFSStorage expects a ResourceEntity to be set");
    }
    if (!(resourceEntity instanceof ResourceEntity)) {
      throw new TypeError("OfflineResourcesOPFSStorage expects an object of type ResourceEntity");
    }
    if (!resourceEntity.id) {
      throw new TypeError("OfflineResourcesOPFSStorage expects ResourceEntity id to be set");
    }
    if (!resourceEntity.permission) {
      throw new TypeError("OfflineResourcesOPFSStorage::set expects ResourceEntity permission to be set");
    }
    if (resourceEntity.isMetadataDecrypted()) {
      throw new TypeError("OfflineResourcesOPFSStorage::set expects ResourceEntity metadata to be encrypted");
    }
  }
}

export default OfflineResourcesOPFSStorage;
