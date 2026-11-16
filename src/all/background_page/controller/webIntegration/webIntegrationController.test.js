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
import WebIntegrationController from "./webIntegrationController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { readWorker } from "../../model/entity/worker/workerEntity.test.data";
import ResourceInProgressCacheService from "../../service/cache/resourceInProgressCache.service";
import { QuickAccessService } from "../../service/ui/quickAccess.service";
import PasswordDraftsService from "../../service/passwordDraft/passwordDraftsService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import ExternalResourceEntity from "../../model/entity/resource/external/externalResourceEntity";

describe("WebIntegrationController", () => {
  let controller, resourceToSave;

  beforeEach(() => {
    jest.resetAllMocks();
    controller = new WebIntegrationController(readWorker(), new AccountEntity(defaultAccountDto()));
    resourceToSave = {
      name: "Register",
      url: "https://signup.example.com/register?token=secret#step",
      username: "ada@passbolt.com",
      password: "generated-password",
    };
    jest.spyOn(ResourceInProgressCacheService, "set").mockResolvedValue();
    jest.spyOn(QuickAccessService, "open").mockResolvedValue();
    jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(null);
    jest.spyOn(PasswordDraftsService.prototype, "updateWithSubmittedCredentials").mockResolvedValue(null);
  });

  describe("WebIntegrationController::autosave", () => {
    it("Should cache the submitted credentials and open the save window", async () => {
      expect.assertions(3);

      await controller.autosave(resourceToSave);

      const resource = ResourceInProgressCacheService.set.mock.calls[0][0];
      expect(resource).toBeInstanceOf(ExternalResourceEntity);
      expect(resource.toDto()).toEqual(
        expect.objectContaining({
          name: "Register",
          uris: ["https://signup.example.com/register"],
          username: "ada@passbolt.com",
          secret_clear: "generated-password",
        }),
      );
      expect(QuickAccessService.open).toHaveBeenCalledWith([{ name: "feature", value: "autosave-credentials" }]);
    });

    it("Should complete the password draft of the page and forward its id to the save window", async () => {
      expect.assertions(2);
      jest
        .spyOn(PasswordDraftsService.prototype, "updateWithSubmittedCredentials")
        .mockResolvedValue("3f2f1a8e-5d3c-4b7a-9c1e-2a6b8d0e4f11");

      await controller.autosave(resourceToSave);

      expect(PasswordDraftsService.prototype.updateWithSubmittedCredentials).toHaveBeenCalledWith(resourceToSave, null);
      expect(QuickAccessService.open).toHaveBeenCalledWith([
        { name: "feature", value: "autosave-credentials" },
        { name: "passwordDraftId", value: "3f2f1a8e-5d3c-4b7a-9c1e-2a6b8d0e4f11" },
      ]);
    });

    it("Should complete the password draft with the remembered passphrase", async () => {
      expect.assertions(1);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("ada@passbolt.com");

      await controller.autosave(resourceToSave);

      expect(PasswordDraftsService.prototype.updateWithSubmittedCredentials).toHaveBeenCalledWith(
        resourceToSave,
        "ada@passbolt.com",
      );
    });

    it("Should open the save window even if the password draft cannot be completed", async () => {
      expect.assertions(1);
      jest.spyOn(console, "error").mockImplementation(() => {});
      jest
        .spyOn(PasswordDraftsService.prototype, "updateWithSubmittedCredentials")
        .mockRejectedValue(new Error("Cannot complete the draft"));

      await controller.autosave(resourceToSave);

      expect(QuickAccessService.open).toHaveBeenCalledWith([{ name: "feature", value: "autosave-credentials" }]);
    });
  });
});
