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
 * @since         5.4.0
 */

import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import AccountEntity from "../../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../../model/entity/account/accountEntity.test.data";
import { defaultResourceDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import DeleteResourceService from "./deleteResourceService";
import ResourceLocalStorage from "../../local_storage/resourceLocalStorage";
import ProgressService from "../../progress/progressService";
import UserPassphraseRequiredError from "passbolt-styleguide/src/shared/error/userPassphraseRequiredError";

jest.mock("../../../service/progress/progressService");

beforeEach(() => {
  jest.clearAllMocks();
});

describe("DeleteResourceService", () => {
  let deleteResourceService, worker;
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = defaultApiClientOptions();

  beforeEach(async () => {
    worker = {
      port: {
        emit: jest.fn(),
      },
    };
    deleteResourceService = new DeleteResourceService(account, apiClientOptions, new ProgressService(worker, ""));
    jest.spyOn(ResourceLocalStorage, "deleteResources");
    // Keep OPFS cleanup inert in these unit tests.
    jest.spyOn(deleteResourceService.offlineResourcesOPFSStorage, "deleteResources").mockResolvedValue();
    jest.spyOn(deleteResourceService.offlineSecretsOPFSStorage, "deleteByResourceIds").mockResolvedValue();
  });

  describe("DeleteResourceService::deleteResources", () => {
    it("Should delete the resources and call local storage update", async () => {
      expect.assertions(5);

      const resourceDto1 = defaultResourceDto();
      const resourceDto2 = defaultResourceDto();
      const resourceDto3 = defaultResourceDto();
      jest.spyOn(deleteResourceService.resourceService, "delete").mockImplementation(() => {});
      await deleteResourceService.deleteResources([resourceDto1.id, resourceDto2.id, resourceDto3.id]);

      expect(deleteResourceService.resourceService.delete).toHaveBeenCalledTimes(3);
      expect(deleteResourceService.resourceService.delete).toHaveBeenCalledWith(resourceDto1.id);
      expect(deleteResourceService.resourceService.delete).toHaveBeenCalledWith(resourceDto2.id);
      expect(deleteResourceService.resourceService.delete).toHaveBeenCalledWith(resourceDto3.id);
      expect(ResourceLocalStorage.deleteResources).toHaveBeenCalledWith([
        resourceDto1.id,
        resourceDto2.id,
        resourceDto3.id,
      ]);
    });

    it("Should call progress service during the different steps of deletion", async () => {
      expect.assertions(3);

      const resourceDto1 = defaultResourceDto();
      const resourceDto2 = defaultResourceDto();
      const resourceDto3 = defaultResourceDto();
      jest.spyOn(deleteResourceService.resourceService, "delete").mockImplementation(() => {});
      await deleteResourceService.deleteResources([resourceDto1.id, resourceDto2.id, resourceDto3.id]);

      expect(deleteResourceService.progressService.finishStep).toHaveBeenCalledTimes(2);
      expect(deleteResourceService.progressService.finishStep).toHaveBeenCalledWith("Deleting Resource(s)", true);
      expect(deleteResourceService.progressService.finishStep).toHaveBeenCalledWith(
        "Updating resources local storage",
        true,
      );
    });

    it("Should not touch the offline storages if none of the resources is offline", async () => {
      expect.assertions(2);

      const resourceDto = defaultResourceDto();
      jest.spyOn(deleteResourceService.resourceService, "delete").mockImplementation(() => {});
      await deleteResourceService.deleteResources([resourceDto.id]);

      expect(deleteResourceService.offlineResourcesOPFSStorage.deleteResources).not.toHaveBeenCalled();
      expect(deleteResourceService.offlineSecretsOPFSStorage.deleteByResourceIds).not.toHaveBeenCalled();
    });

    it("Should delete the offline copies with the passphrase if a resource is offline", async () => {
      expect.assertions(4);

      const resourceDto = defaultResourceDto();
      const passphrase = "passphrase";
      jest.spyOn(deleteResourceService.resourceService, "delete").mockImplementation(() => {});
      jest
        .spyOn(deleteResourceService.offlineResourcesOPFSStorage, "getOfflineResourcesByIds")
        .mockResolvedValue([resourceDto]);
      await deleteResourceService.deleteResources([resourceDto.id], passphrase);

      expect(deleteResourceService.progressService.updateGoals).toHaveBeenCalledWith(3);
      expect(deleteResourceService.progressService.finishStep).toHaveBeenCalledWith(
        "Updating offline resources storage",
        true,
      );
      expect(deleteResourceService.offlineResourcesOPFSStorage.deleteResources).toHaveBeenCalledWith(
        [resourceDto.id],
        passphrase,
      );
      expect(deleteResourceService.offlineSecretsOPFSStorage.deleteByResourceIds).toHaveBeenCalledWith(
        [resourceDto.id],
        passphrase,
      );
    });

    it("Should throw before deleting anything if a resource is offline and no passphrase is available", async () => {
      expect.assertions(2);

      const resourceDto = defaultResourceDto();
      jest.spyOn(deleteResourceService.resourceService, "delete").mockImplementation(() => {});
      jest
        .spyOn(deleteResourceService.offlineResourcesOPFSStorage, "getOfflineResourcesByIds")
        .mockResolvedValue([resourceDto]);

      await expect(deleteResourceService.deleteResources([resourceDto.id])).rejects.toThrow(
        UserPassphraseRequiredError,
      );
      expect(deleteResourceService.resourceService.delete).not.toHaveBeenCalled();
    });
  });
});
