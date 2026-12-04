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
 * @since         4.9.4
 */
import ResourceLocalStorage from "../local_storage/resourceLocalStorage";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import FindAndUpdateResourcesLocalStorage from "./findAndUpdateResourcesLocalStorageService";
import { assertArrayUUID } from "passbolt-styleguide/src/shared/utils/assertions";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";

/**
 * The service aims to get resources from the local storage if it is set, or retrieve them from the API and
 * set the local storage.
 */
export default class GetOrFindResourcesService {
  /**
   *
   * @param {AccountEntity} account The user account
   * @param {ApiClientOptions} apiClientOptions The api client options
   */
  constructor(account, apiClientOptions) {
    this.account = account;
    this.getOrFindResourceTypesService = new GetOrFindResourceTypesService(account, apiClientOptions);
    this.findAndUpdateResourcesLocalStorage = new FindAndUpdateResourcesLocalStorage(account, apiClientOptions);
  }

  /**
   * Get or find all the resources.
   * @param {string|null} [passphrase = null] The passphrase to use to decrypt the metadata. Marked as optional as it
   * might be available in the passphrase session storage.
   * @returns {Promise<ResourcesCollection>}
   */
  async getOrFindAll(passphrase = null) {
    const hasRuntimeCache = ResourceLocalStorage.hasCachedData();
    const resourcesDto = await ResourceLocalStorage.get();
    // Return local storage data if the storage was initialized.
    if (resourcesDto) {
      // No validation if data were in runtime cache, they were validate by the one which set it.
      return new ResourcesCollection(resourcesDto, { validate: !hasRuntimeCache });
    }

    // Otherwise retrieve the resources and update the local storage.
    const resourcesCollection = await this.findAndUpdateResourcesLocalStorage.findAndUpdateAll({}, passphrase);

    // Validation is not necessary has the data have been refreshed in the runtime cache and validated by the update all.
    return resourcesCollection;
  }

  /**
   * Returns the possible resources to suggest given an url.
   * @param {string} url The url to suggest for.
   * @param {"username"|"password"|"otp"} fieldType The field type to suggest for
   * @return {Promise<ResourcesCollection>}
   */
  async getOrFindSuggested(url, fieldType) {
    const filterResourceTypes =
      fieldType === "otp"
        ? (resourceTypes) => resourceTypes.filterByTOTPResourceTypes()
        : (resourceTypes) => resourceTypes.filterByPasswordResourceTypes();
    return this._getOrFindSuggestedByResourceTypes(url, filterResourceTypes);
  }

  /**
   * Returns the resources to suggest given an url, restricted to the resource types the quick access supports.
   * @param {string} url The url to suggest for.
   * @return {Promise<ResourcesCollection>}
   */
  async getOrFindSuggestedForQuickAccess(url) {
    return this._getOrFindSuggestedByResourceTypes(url, (resourceTypes) =>
      resourceTypes.filterByQuickAccessResourceTypes(),
    );
  }

  /**
   * Returns the possible resources to suggest given an url, restricted to the given resource types filter.
   * @param {string} url The url to suggest for.
   * @param {function(ResourceTypesCollection): void} filterResourceTypes The filter to apply on the resource types.
   * @return {Promise<ResourcesCollection>}
   * @private
   */
  async _getOrFindSuggestedByResourceTypes(url, filterResourceTypes) {
    if (!url) {
      return new ResourcesCollection([]);
    }

    const resourcesCollection = await this.getOrFindAll();
    const resourceTypesCollection = await this.getOrFindResourceTypesService.getOrFindAll();

    // Filter resource types according to what we need.
    filterResourceTypes(resourceTypesCollection);

    // Filter by resource types.
    resourcesCollection.filterByResourceTypes(resourceTypesCollection);

    // Filter by suggested resources.
    resourcesCollection.filterBySuggestResources(url);

    return resourcesCollection;
  }

  /**
   * Returns all the resources matching the given ids.
   * @param {array<string>} resourceIds The resources to find.
   * @return {Promise<ResourcesCollection>}
   */
  async getOrFindByIds(resourceIds) {
    assertArrayUUID(resourceIds);

    const resourcesCollection = await this.getOrFindAll();
    resourcesCollection.filterByPropertyValueIn("id", resourceIds);

    return resourcesCollection;
  }
}
