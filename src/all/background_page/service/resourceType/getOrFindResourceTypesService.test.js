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

import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import GetOrFindResourceTypesService from "./getOrFindResourceTypesService";
import ResourceTypeLocalStorage from "../local_storage/resourceTypeLocalStorage";
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import UserActiveSessionEntity, {
  USER_ACTIVE_SESSION_OFFLINE,
} from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity";
import { defaultUserActiveSessionDto } from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity.test.data";
import LocalStorageMetadataEntity from "../../model/entity/localStorage/localStorageMetadataEntity";
import GetOrFindActiveSessionService from "../activeSession/getOrFindActiveSessionService";
import GetSessionTimestampsService from "../sessionTimestamps/getSessionTimestampsService";
import SessionTimestampsEntity from "passbolt-styleguide/src/shared/models/entity/sessionTimestamps/sessionTimestampsEntity";
import { defaultSessionTimestampsDto } from "passbolt-styleguide/src/shared/models/entity/sessionTimestamps/sessionTimestampsEntity.test.data";
import PasskeyContentScriptRegistrationService from "../passkey/passkeyContentScriptRegistrationService";

const mockActiveSession = ({ last_logged_in, ...data } = {}) => {
  jest
    .spyOn(GetOrFindActiveSessionService.prototype, "getOrFind")
    .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto(data)));
  jest
    .spyOn(GetSessionTimestampsService.prototype, "get")
    .mockResolvedValue(
      last_logged_in ? new SessionTimestampsEntity(defaultSessionTimestampsDto({ last_logged_in })) : null,
    );
};
describe("GetOrFindResourceTypesService", () => {
  let service, account, storage;

  beforeEach(async () => {
    jest.clearAllMocks();
    account = new AccountEntity(defaultAccountDto());
    service = new GetOrFindResourceTypesService(account, defaultApiClientOptions());
    storage = new ResourceTypeLocalStorage(account);
    await storage.flush();
  });

  describe("::getOrFindAll", () => {
    it("returns the resource types collection from the local storage on hot cache without delegating to the find-all service.", async () => {
      expect.assertions(2);
      const resourceTypesDto = resourceTypesCollectionDto();
      await storage.setData(new ResourceTypesCollection(resourceTypesDto));
      jest.spyOn(service.resourceTypeService, "findAll");

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).not.toHaveBeenCalled();
      expect(result.toDto(storage.DEFAULT_CONTAIN)).toEqual(
        new ResourceTypesCollection(resourceTypesDto).toDto(storage.DEFAULT_CONTAIN),
      );
    });

    it("delegates to the find-and-update service on cold cache and returns its result.", async () => {
      expect.assertions(2);
      mockActiveSession();
      const resourceTypesDto = resourceTypesCollectionDto();
      const expected = new ResourceTypesCollection(resourceTypesDto);
      jest.spyOn(service.resourceTypeService, "findAll").mockImplementation(() => expected);

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).toHaveBeenCalledTimes(1);
      expect(result).toStrictEqual(expected);
    });

    it("reconciles the passkey content scripts once it stored the fetched resource types", async () => {
      expect.assertions(2);
      mockActiveSession();
      jest.spyOn(service.resourceTypeService, "findAll").mockImplementation(() => resourceTypesCollectionDto());
      let storedWhenReconciled;
      jest.spyOn(PasskeyContentScriptRegistrationService, "reconcile").mockImplementation(async () => {
        storedWhenReconciled = await storage.getData();
      });

      await service.getOrFindAll();

      expect(PasskeyContentScriptRegistrationService.reconcile).toHaveBeenCalledWith(account);
      expect(storedWhenReconciled).toEqual(resourceTypesCollectionDto());
    });

    it("does not reconcile the passkey content scripts when it returns the stored resource types", async () => {
      expect.assertions(1);
      await storage.setData(new ResourceTypesCollection(resourceTypesCollectionDto()));
      jest.spyOn(PasskeyContentScriptRegistrationService, "reconcile");

      await service.getOrFindAll();

      expect(PasskeyContentScriptRegistrationService.reconcile).not.toHaveBeenCalled();
    });

    it("refreshes from the API when the online session logged in after the cache was written.", async () => {
      expect.assertions(2);
      await storage.setData(new ResourceTypesCollection(resourceTypesCollectionDto()));
      await storage.setMetadata(new LocalStorageMetadataEntity({ last_updated: "2025-08-02T00:00:00+00:00" }));
      mockActiveSession({ last_logged_in: "2025-08-04T18:58:11+00:00" });
      const expected = new ResourceTypesCollection(resourceTypesCollectionDto());
      jest.spyOn(service.resourceTypeService, "findAll").mockImplementation(() => expected);

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).toHaveBeenCalledTimes(1);
      expect(result).toStrictEqual(expected);
    });

    it("returns the cache when the online session logged in before the cache was written.", async () => {
      expect.assertions(2);
      const resourceTypesDto = resourceTypesCollectionDto();
      await storage.setData(new ResourceTypesCollection(resourceTypesDto));
      await storage.setMetadata(new LocalStorageMetadataEntity({ last_updated: "2025-08-02T00:00:00+00:00" }));
      mockActiveSession({ last_logged_in: "2025-08-01T00:00:00+00:00" });
      jest.spyOn(service.resourceTypeService, "findAll");

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).not.toHaveBeenCalled();
      expect(result.toDto(storage.DEFAULT_CONTAIN)).toEqual(
        new ResourceTypesCollection(resourceTypesDto).toDto(storage.DEFAULT_CONTAIN),
      );
    });

    it("returns the cache for an online session even when it logged in after the cache was written if server is not reachable.", async () => {
      expect.assertions(2);
      const resourceTypesDto = resourceTypesCollectionDto();
      await storage.setData(new ResourceTypesCollection(resourceTypesDto));
      await storage.setMetadata(new LocalStorageMetadataEntity({ last_updated: "2025-08-02T00:00:00+00:00" }));
      mockActiveSession({
        is_server_reachable: false,
        last_logged_in: "2025-08-04T18:58:11+00:00",
      });
      jest.spyOn(service.resourceTypeService, "findAll");

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).not.toHaveBeenCalled();
      expect(result.toDto(storage.DEFAULT_CONTAIN)).toEqual(
        new ResourceTypesCollection(resourceTypesDto).toDto(storage.DEFAULT_CONTAIN),
      );
    });

    it("returns the cache for an offline session even when it logged in after the cache was written.", async () => {
      expect.assertions(2);
      const resourceTypesDto = resourceTypesCollectionDto();
      await storage.setData(new ResourceTypesCollection(resourceTypesDto));
      await storage.setMetadata(new LocalStorageMetadataEntity({ last_updated: "2025-08-02T00:00:00+00:00" }));
      mockActiveSession({
        type: USER_ACTIVE_SESSION_OFFLINE,
        is_server_reachable: false,
        last_logged_in: "2025-08-04T18:58:11+00:00",
      });
      jest.spyOn(service.resourceTypeService, "findAll");

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).not.toHaveBeenCalled();
      expect(result.toDto(storage.DEFAULT_CONTAIN)).toEqual(
        new ResourceTypesCollection(resourceTypesDto).toDto(storage.DEFAULT_CONTAIN),
      );
    });

    it("returns null if the active session is offline and local storage is empty.", async () => {
      expect.assertions(2);
      mockActiveSession({
        type: USER_ACTIVE_SESSION_OFFLINE,
      });
      jest.spyOn(service.resourceTypeService, "findAll");

      const result = await service.getOrFindAll();

      expect(service.resourceTypeService.findAll).not.toHaveBeenCalled();
      expect(result).toBeNull();
    });
  });

  describe("::getOrFindById", () => {
    it("returns the resource type of the given id.", async () => {
      expect.assertions(1);
      const resourceTypesDto = resourceTypesCollectionDto();
      await storage.setData(new ResourceTypesCollection(resourceTypesDto));

      const result = await service.getOrFindById(resourceTypesDto[1].id);

      expect(result.toDto()).toEqual(new ResourceTypesCollection(resourceTypesDto).items[1].toDto());
    });

    it("returns undefined when no resource type has the given id.", async () => {
      expect.assertions(1);
      await storage.setData(new ResourceTypesCollection(resourceTypesCollectionDto()));

      const result = await service.getOrFindById("d57c10f5-639d-5160-9c81-8a0c6c4ec856");

      expect(result).toBeUndefined();
    });

    it("refuses an id that is not a uuid.", async () => {
      expect.assertions(1);
      await expect(service.getOrFindById("not-a-uuid")).rejects.toThrow("The resource type id should be a valid UUID");
    });
  });
});
