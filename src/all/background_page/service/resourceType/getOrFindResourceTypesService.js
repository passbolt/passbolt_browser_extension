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
 * @since         6.0.0
 */
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import ResourceTypeLocalStorage from "../local_storage/resourceTypeLocalStorage";
import ResourceTypeService from "../api/resourceType/resourceTypeService";
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import GetOrFindActiveSessionService from "../activeSession/getOrFindActiveSessionService";
import GetSessionTimestampsService from "../sessionTimestamps/getSessionTimestampsService";
import PasskeyContentScriptRegistrationService from "../passkey/passkeyContentScriptRegistrationService";

/**
 * The service aims to get resource types from the local storage if it is set, or retrieve them from the API and
 * set the local storage.
 */
class GetOrFindResourceTypesService {
  /**
   * Constructor.
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.account = account;
    this.resourceTypeService = new ResourceTypeService(apiClientOptions);
    this.resourceTypeLocalStorage = new ResourceTypeLocalStorage(account);
    this.getOrFindActiveSessionService = new GetOrFindActiveSessionService(account, apiClientOptions);
    this.getSessionTimestampsService = new GetSessionTimestampsService(account);
  }

  /**
   * Get or find all resource types.
   * @returns {Promise<ResourceTypesCollection>}
   */
  async getOrFindAll() {
    const activeSession = await this.getOrFindActiveSessionService.getOrFind();
    const lastLoggedIn = (await this.getSessionTimestampsService.get())?.lastLoggedIn;
    // Only an online session with a server reachable refreshes stale data; an offline session cannot reach the API.
    const isStale =
      activeSession.isSessionOnline &&
      activeSession.isServerReachable &&
      (await this.resourceTypeLocalStorage.isStaleSinceLastLoggedIn(lastLoggedIn));
    if (!isStale) {
      const resourceTypesDto = await this.resourceTypeLocalStorage.getData();
      if (typeof resourceTypesDto !== "undefined") {
        return new ResourceTypesCollection(resourceTypesDto);
      } else if (activeSession.isSessionOffline) {
        return null;
      }
    }
    const resourceTypeDtos = await this.resourceTypeService.findAll();
    const resourceTypesCollection = new ResourceTypesCollection(resourceTypeDtos);
    await this.resourceTypeLocalStorage.setData(resourceTypesCollection);
    // The passkey resource type may have been enabled or disabled.
    await PasskeyContentScriptRegistrationService.reconcile(this.account);
    return resourceTypesCollection;
  }

  /**
   * Get or find a resource type by its id.
   * @param {string} resourceTypeId The resource type id.
   * @returns {Promise<ResourceTypeEntity|undefined>} The resource type, undefined when none has this id.
   * @throws {Error} If the resource type id is not a uuid.
   */
  async getOrFindById(resourceTypeId) {
    assertUuid(resourceTypeId, "The resource type id should be a valid UUID");
    const resourceTypes = await this.getOrFindAll();
    return resourceTypes.getFirstById(resourceTypeId);
  }
}

export default GetOrFindResourceTypesService;
