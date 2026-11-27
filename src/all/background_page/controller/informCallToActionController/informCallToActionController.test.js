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
 * @since         5.11.0
 */

import InformCallToActionController from "./informCallToActionController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import { v4 as uuidv4 } from "uuid";
import { QuickAccessService } from "../../service/ui/quickAccess.service";
import WorkerService from "../../service/worker/workerService";
import { readWorker } from "../../model/entity/worker/workerEntity.test.data";
import MockPort from "passbolt-styleguide/src/react-extension/test/mock/MockPort";
import { defaultResourceDtosCollection } from "passbolt-styleguide/src/shared/models/entity/resource/resourcesCollection.test.data";
import UserActiveSessionEntity, {
  USER_ACTIVE_SESSION_ONLINE,
} from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity";
import {
  defaultUserActiveSessionDto,
  offlineUserActiveSessionDto,
} from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity.test.data";
import GetOrFindResourcesService from "../../service/resource/getOrFindResourcesService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import GetOrFindOfflineResourcesService from "../../service/resource/getOrFindOfflineResourcesService";
import GetOrFindActiveSessionService from "../../service/activeSession/getOrFindActiveSessionService";
import ResourceLocalStorage from "../../service/local_storage/resourceLocalStorage";
import ResourceTypeLocalStorage from "../../service/local_storage/resourceTypeLocalStorage";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import {
  defaultResourceDto,
  resourceStandaloneCustomFieldsDto,
  resourceStandaloneNoteDto,
  resourceStandaloneTotpDto,
} from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import { defaultResourceMetadataDto } from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity.test.data";

describe("InformCallToActionController", () => {
  let requestId, worker, port, controller, suggestedResources;

  beforeEach(() => {
    jest.clearAllMocks();

    requestId = uuidv4();
    port = new MockPort();
    const account = new AccountEntity(defaultAccountDto());
    worker = readWorker({ tab: { url: "https://www.passbolt.com", id: 1 }, port });

    controller = new InformCallToActionController(worker, defaultApiClientOptions(), account);
  });

  describe("InformCallToActionController::getSuggestedResourcesCount", () => {
    beforeEach(() => {
      suggestedResources = defaultResourceDtosCollection();

      jest.spyOn(port, "emit");
      jest
        .spyOn(controller.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto()));
      jest.spyOn(GetOrFindResourcesService.prototype, "getOrFindSuggested").mockResolvedValue(suggestedResources);
      jest
        .spyOn(GetOrFindOfflineResourcesService.prototype, "getOrFindSuggested")
        .mockResolvedValue(suggestedResources);
    });

    it("Should emit SUCCESS with the count of suggested resources", async () => {
      expect.assertions(3);

      await controller.getSuggestedResourcesCount(requestId, "username");

      expect(GetOrFindResourcesService.prototype.getOrFindSuggested).toHaveBeenCalledTimes(1);
      expect(GetOrFindResourcesService.prototype.getOrFindSuggested).toHaveBeenCalledWith(worker.tab.url, "username");
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", suggestedResources.length);
    });

    it("Should count the passkeys of the conditional request the page holds on a username field", async () => {
      expect.assertions(2);
      jest.spyOn(PendingPasskeyRequestService, "findHeldForField").mockReturnValueOnce({
        requestId: "f3a9d1c4-62b8-4e0f-9b7a-2c5d8e1f4a30",
        pendingRequest: { passkeys: new ResourcesCollection([resourcePasskeyDto(), resourcePasskeyDto()]) },
      });

      await controller.getSuggestedResourcesCount(requestId, "username");

      expect(PendingPasskeyRequestService.findHeldForField).toHaveBeenCalledWith(worker.tab.id, "username", false);
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", suggestedResources.length + 2);
    });

    it("Should count the passkeys of the conditional request the page holds on a password field asking for a passkey", async () => {
      expect.assertions(2);
      jest.spyOn(PendingPasskeyRequestService, "findHeldForField").mockReturnValueOnce({
        requestId: "f3a9d1c4-62b8-4e0f-9b7a-2c5d8e1f4a30",
        pendingRequest: { passkeys: new ResourcesCollection([resourcePasskeyDto(), resourcePasskeyDto()]) },
      });

      await controller.getSuggestedResourcesCount(requestId, "password", true);

      expect(PendingPasskeyRequestService.findHeldForField).toHaveBeenCalledWith(worker.tab.id, "password", true);
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", suggestedResources.length + 2);
    });

    it("Should emit SUCCESS with the count of suggested resources if no field type is provided", async () => {
      expect.assertions(3);

      await controller.getSuggestedResourcesCount(requestId);

      expect(GetOrFindResourcesService.prototype.getOrFindSuggested).toHaveBeenCalledTimes(1);
      expect(GetOrFindResourcesService.prototype.getOrFindSuggested).toHaveBeenCalledWith(worker.tab.url, undefined);
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", 4);
    });

    it("Should get the suggested resources from the offline storage when the session is offline", async () => {
      expect.assertions(3);

      jest
        .spyOn(controller.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(offlineUserActiveSessionDto()));

      await controller.getSuggestedResourcesCount(requestId, "username");

      expect(GetOrFindOfflineResourcesService.prototype.getOrFindSuggested).toHaveBeenCalledWith(
        worker.tab.url,
        "username",
      );
      expect(GetOrFindResourcesService.prototype.getOrFindSuggested).not.toHaveBeenCalled();
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", suggestedResources.length);
    });

    it.each(["username", "password", "otp"])(
      "Should count only the password or TOTP resource, never a matching note or custom fields resource, for a %s field",
      async (fieldType) => {
        expect.assertions(1);
        // Let the real service run against the local storage to check the resource type filtering.
        GetOrFindResourcesService.prototype.getOrFindSuggested.mockRestore();

        const matchingPassword = defaultResourceDto({
          metadata: defaultResourceMetadataDto({ uris: ["https://passbolt.com"] }),
        });
        const matchingTotp = resourceStandaloneTotpDto({
          metadata: defaultResourceMetadataDto({ uris: ["https://passbolt.com"] }),
        });
        const matchingNote = resourceStandaloneNoteDto({
          metadata: defaultResourceMetadataDto({ uris: ["https://passbolt.com"] }),
        });
        const matchingCustomFields = resourceStandaloneCustomFieldsDto({
          metadata: defaultResourceMetadataDto({ uris: ["https://passbolt.com"] }),
        });

        jest
          .spyOn(GetOrFindActiveSessionService.prototype, "getOrFind")
          .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto()));
        jest
          .spyOn(ResourceLocalStorage, "get")
          .mockResolvedValue([matchingPassword, matchingTotp, matchingNote, matchingCustomFields]);
        jest.spyOn(ResourceTypeLocalStorage.prototype, "isStaleSinceLastLoggedIn").mockResolvedValue(false);
        jest.spyOn(ResourceTypeLocalStorage.prototype, "getData").mockResolvedValue(resourceTypesCollectionDto());

        await controller.getSuggestedResourcesCount(requestId, fieldType);

        expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS", 1);
      },
    );

    it("Should catch and emit ERROR when getOrFindSuggested throws an error", async () => {
      expect.assertions(1);

      const error = new Error();
      jest.spyOn(GetOrFindResourcesService.prototype, "getOrFindSuggested").mockRejectedValue(error);

      await controller.getSuggestedResourcesCount(requestId);

      expect(port.emit).toHaveBeenCalledWith(requestId, "ERROR", error);
    });
  });

  describe("InformCallToActionController::execute", () => {
    beforeEach(() => {
      jest.spyOn(port, "emit");
      jest
        .spyOn(controller.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue({ isAuthenticated: true, isMfaRequired: false });
    });

    it("Should open quick access when user is not authenticated", async () => {
      expect.assertions(3);

      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockResolvedValue({ isAuthenticated: false });
      jest.spyOn(QuickAccessService, "open").mockResolvedValue();

      await controller.execute(requestId);

      expect(controller.getOrFindActiveSessionService.getOrFind).toHaveBeenCalledTimes(1);
      expect(QuickAccessService.open).toHaveBeenCalledWith([{ name: "feature", value: "login" }]);
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS");
    });

    it("Should open trusted domain tab when MFA is required", async () => {
      expect.assertions(3);

      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockResolvedValue({
        isAuthenticated: true,
        isMfaRequired: true,
      });
      jest.spyOn(controller.openTrustedDomainTabService, "openTab").mockResolvedValue();

      await controller.execute(requestId);

      expect(controller.getOrFindActiveSessionService.getOrFind).toHaveBeenCalledTimes(1);
      expect(controller.openTrustedDomainTabService.openTab).toHaveBeenCalledTimes(1);
      expect(port.emit).toHaveBeenCalledWith(requestId, "SUCCESS");
    });

    it("Should open in-form menu from web integration worker when fully authenticated", async () => {
      expect.assertions(3);

      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockResolvedValue(
        new UserActiveSessionEntity({
          is_authenticated: true,
          is_mfa_required: false,
          type: USER_ACTIVE_SESSION_ONLINE,
        }),
      );
      jest.spyOn(WorkerService, "get").mockResolvedValue({ port });

      const applicationId = "a2bd0dcd-0e2a-4bbb-bd6a-4f6c5a4d1e2f";
      await controller.execute(requestId, applicationId);

      expect(controller.getOrFindActiveSessionService.getOrFind).toHaveBeenCalledTimes(1);
      expect(WorkerService.get).toHaveBeenCalledWith("WebIntegration", worker.tab.id);
      // The clicked call-to-action must be named, so the web integration serves the right field.
      expect(port.emit).toHaveBeenCalledWith("passbolt.in-form-menu.open", applicationId);
    });

    it("Should catch and emit ERROR when an error occurs in getOrFindActiveSessionService", async () => {
      expect.assertions(1);

      const error = new Error();
      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockRejectedValue(error);

      await controller.execute(requestId);

      expect(port.emit).toHaveBeenCalledWith(requestId, "ERROR", error);
    });

    it("Should catch and emit ERROR when an error occurs in QuickAccessService", async () => {
      expect.assertions(1);

      const error = new Error();
      jest
        .spyOn(controller.getOrFindActiveSessionService, "getOrFind")
        .mockResolvedValue(new UserActiveSessionEntity(defaultUserActiveSessionDto({ is_authenticated: false })));
      jest.spyOn(QuickAccessService, "open").mockRejectedValue(error);

      await controller.execute();

      expect(port.emit).toHaveBeenCalledWith(undefined, "ERROR", error);
    });

    it("Should catch and emit ERROR when an error occurs in openTrustedDomainTabService", async () => {
      expect.assertions(1);

      const error = new Error();
      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockResolvedValue(
        new UserActiveSessionEntity({
          is_authenticated: true,
          is_mfa_required: true,
          type: USER_ACTIVE_SESSION_ONLINE,
        }),
      );
      jest.spyOn(controller.openTrustedDomainTabService, "openTab").mockRejectedValue(error);

      await controller.execute();

      expect(port.emit).toHaveBeenCalledWith(undefined, "ERROR", error);
    });

    it("Should catch and emit ERROR when an error occurs in WorkerService", async () => {
      expect.assertions(1);

      const error = new Error();
      jest.spyOn(controller.getOrFindActiveSessionService, "getOrFind").mockResolvedValue(
        new UserActiveSessionEntity({
          is_authenticated: true,
          is_mfa_required: false,
          type: USER_ACTIVE_SESSION_ONLINE,
        }),
      );
      jest.spyOn(WorkerService, "get").mockRejectedValue(error);

      await controller.execute();

      expect(port.emit).toHaveBeenCalledWith(undefined, "ERROR", error);
    });
  });
});
