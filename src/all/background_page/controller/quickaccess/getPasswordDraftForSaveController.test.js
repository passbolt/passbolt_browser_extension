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
import GetPasswordDraftForSaveController from "./getPasswordDraftForSaveController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { readWorker } from "../../model/entity/worker/workerEntity.test.data";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";
import PasswordDraftsService from "../../service/passwordDraft/passwordDraftsService";

const passwordDraftId = "3f2f1a8e-5d3c-4b7a-9c1e-2a6b8d0e4f11";

describe("GetPasswordDraftForSaveController", () => {
  let worker, controller;

  beforeEach(() => {
    jest.resetAllMocks();
    worker = readWorker();
    controller = new GetPasswordDraftForSaveController(worker, null, new AccountEntity(defaultAccountDto()));
    jest.spyOn(GetPassphraseService.prototype, "getPassphrase").mockResolvedValue("ada@passbolt.com");
  });

  describe("GetPasswordDraftForSaveController::exec", () => {
    it("Should return the decrypted password draft as a resource to save", async () => {
      expect.assertions(3);
      jest.spyOn(PasswordDraftsService.prototype, "getForSave").mockResolvedValue({
        name: "Register",
        uri: "https://signup.example.com/register",
        username: "ada@passbolt.com",
        password: "generated-password",
      });

      const result = await controller.exec(passwordDraftId);

      expect(GetPassphraseService.prototype.getPassphrase).toHaveBeenCalledWith(worker);
      expect(PasswordDraftsService.prototype.getForSave).toHaveBeenCalledWith(passwordDraftId, "ada@passbolt.com");
      expect(result).toEqual(
        expect.objectContaining({
          name: "Register",
          uris: ["https://signup.example.com/register"],
          username: "ada@passbolt.com",
          secret_clear: "generated-password",
        }),
      );
    });

    it("Should throw if the password draft does not exist", async () => {
      expect.assertions(1);
      jest.spyOn(PasswordDraftsService.prototype, "getForSave").mockResolvedValue(null);

      await expect(controller.exec(passwordDraftId)).rejects.toThrow("No unsaved password found.");
    });

    it("Should not decrypt the password draft if the passphrase request fails", async () => {
      expect.assertions(2);
      jest.spyOn(GetPassphraseService.prototype, "getPassphrase").mockRejectedValue(new Error("User cancelled"));
      jest.spyOn(PasswordDraftsService.prototype, "getForSave");

      await expect(controller.exec(passwordDraftId)).rejects.toThrow("User cancelled");
      expect(PasswordDraftsService.prototype.getForSave).not.toHaveBeenCalled();
    });

    it("Should throw if the password draft signature does not verify", async () => {
      expect.assertions(1);
      jest.spyOn(PasswordDraftsService.prototype, "getForSave").mockRejectedValue(new Error("Signature error"));

      await expect(controller.exec(passwordDraftId)).rejects.toThrow("Signature error");
    });
  });
});
