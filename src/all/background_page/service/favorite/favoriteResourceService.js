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
 * @since         5.7.0
 */

import FavoriteEntity from "../../model/entity/favorite/favoriteEntity";
import ResourceEntity from "../../model/entity/resource/resourceEntity";
import ResourceModel from "../../model/resource/resourceModel";
import FavoriteApiService from "../../service/api/favorite/favoriteApiService";
import { assertType } from "../../utils/assertions";
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import ResourceLocalStorage from "../local_storage/resourceLocalStorage";
import OfflineResourcesOPFSStorage from "../opfsStorage/offlineResourcesOPFSStorage";
import PassphraseStorageService from "../session_storage/passphraseStorageService";

export default class FavoriteResourceService {
  /**
   * Constructor
   *
   * @param {ApiClientOptions} apiClientOptions
   * @param {AccountEntity} account the user account
   * @public
   */
  constructor(apiClientOptions, account) {
    this.favoriteApiService = new FavoriteApiService(apiClientOptions);
    this.resourceModel = new ResourceModel(apiClientOptions, account);
    this.offlineResourcesOPFSStorage = new OfflineResourcesOPFSStorage(account);
  }

  /**
   * Create a favorite using Passbolt API
   *
   * @param {string} resourceId uuid
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<FavoriteEntity>}
   */
  async addResourceToFavorite(resourceId, passphrase = null) {
    assertUuid(resourceId);
    // The offline copy is signed on write, get the passphrase before calling the API
    if (await this.offlineResourcesOPFSStorage.getOfflineResourceById(resourceId)) {
      passphrase = passphrase || (await PassphraseStorageService.getOrFail());
    }
    const foreignKey = "Resource";
    const favoriteDto = await this.favoriteApiService.create(foreignKey, resourceId);
    const favoriteEntity = new FavoriteEntity(favoriteDto);
    await this.updateFavoriteLocally(resourceId, favoriteEntity, passphrase);
    return favoriteEntity;
  }

  /**
   * Delete a favorite using Passbolt API
   *
   * @param {string} resourceId uuid
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @returns {Promise<void>}
   */
  async removeResourceFromFavorite(resourceId, passphrase = null) {
    assertUuid(resourceId);
    const resourceEntity = await this.resourceModel.getById(resourceId);
    if (!resourceEntity.favorite) {
      return; // already deleted or not finished added...
    }
    // The offline copy is signed on write, get the passphrase before calling the API
    if (await this.offlineResourcesOPFSStorage.getOfflineResourceById(resourceId)) {
      passphrase = passphrase || (await PassphraseStorageService.getOrFail());
    }
    await this.favoriteApiService.delete(resourceEntity.favorite.id);
    await this.updateFavoriteLocally(resourceId, null, passphrase);
  }

  /**
   * Update a favorite association of a resource in local storage
   * Doesn't udpate the favorite remotely
   *
   * @param {string} resourceId
   * @param {FavoriteEntity|null} favoriteEntity or null
   * @param {string|null} [passphrase = null] The user passphrase, read from the session storage if null.
   * @return {Promise<void>}
   * @private
   */
  async updateFavoriteLocally(resourceId, favoriteEntity, passphrase = null) {
    assertUuid(resourceId);
    if (favoriteEntity) {
      assertType(favoriteEntity, FavoriteEntity);
    }
    const resourceDto = await ResourceLocalStorage.getResourceById(resourceId);
    const resourceEntity = new ResourceEntity(resourceDto);
    resourceEntity.favorite = favoriteEntity;
    await ResourceLocalStorage.updateResource(resourceEntity);

    // Mirror the favorite change to offline storage if the resource is cached there.
    if (await this.offlineResourcesOPFSStorage.getOfflineResourceById(resourceId)) {
      await this.offlineResourcesOPFSStorage.updateResourceFavorite(resourceId, favoriteEntity, passphrase);
    }
  }
}
