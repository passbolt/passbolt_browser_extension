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
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import UserAbortsOperationError from "../../error/userAbortsOperationError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetPassphraseService from "../passphrase/getPassphraseService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import PasskeyUserVerificationService from "./passkeyUserVerificationService";
import PasskeyVerificationModeService from "./passkeyVerificationModeService";

describe("PasskeyUserVerificationService", () => {
  const worker = { port: { emit: jest.fn() } };
  const informMenuWorker = { name: InformMenuPagemod.appName, port: { emit: jest.fn() } };
  const service = new PasskeyUserVerificationService(new AccountEntity(defaultAccountDto()), defaultApiClientOptions());

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
    jest.spyOn(GetPassphraseService.prototype, "promptPassphraseInQuickAccess").mockResolvedValue("entered passphrase");
    jest.spyOn(PasskeyVerificationModeService.prototype, "getPromptPurpose");
  });

  describe("::getPassphrase", () => {
    it.each([
      ["preferred", "stored passphrase", "stored passphrase", false],
      ["preferred", null, "entered passphrase", true],
      ["discouraged", "stored passphrase", "stored passphrase", false],
      ["discouraged", null, "entered passphrase", false],
      [undefined, "stored passphrase", "stored passphrase", false],
    ])(
      "should keep the usual prompt for %s verification, stored passphrase %s",
      async (userVerification, storedPassphrase, passphrase, userVerified) => {
        expect.assertions(3);
        jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(storedPassphrase);
        await expect(service.getPassphrase(worker, userVerification, "example.com", "get")).resolves.toStrictEqual({
          passphrase,
          userVerified,
        });
        expect(PasskeyVerificationModeService.prototype.getPromptPurpose).not.toHaveBeenCalled();
        expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledTimes(storedPassphrase ? 0 : 1);
      },
    );

    it("should prompt without the passkey variant for preferred verification", async () => {
      expect.assertions(1);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(null);
      await service.getPassphrase(worker, "preferred", "example.com", "get");
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, undefined);
    });

    it.each([["verify-organisation"], ["verify"]])(
      "should prompt with the %s purpose for required verification, even with a remembered passphrase",
      async (purpose) => {
        expect.assertions(3);
        jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
        PasskeyVerificationModeService.prototype.getPromptPurpose.mockResolvedValue(purpose);

        await expect(service.getPassphrase(worker, "required", "example.com", "get")).resolves.toStrictEqual({
          passphrase: "entered passphrase",
          userVerified: true,
        });
        expect(PasskeyVerificationModeService.prototype.getPromptPurpose).toHaveBeenCalledWith(worker, "example.com");
        expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, {
          passkeyPrompt: { rpId: "example.com", purpose, ceremony: "get" },
        });
      },
    );

    it("should use the remembered passphrase for required verification when the unlocked session counts", async () => {
      expect.assertions(2);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
      PasskeyVerificationModeService.prototype.getPromptPurpose.mockResolvedValue("unlock");

      await expect(service.getPassphrase(worker, "required", "example.com", "create")).resolves.toStrictEqual({
        passphrase: "stored passphrase",
        userVerified: true,
      });
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
    });

    it("should prompt to unlock for required verification when the unlocked session counts and no passphrase is remembered", async () => {
      expect.assertions(2);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(null);
      PasskeyVerificationModeService.prototype.getPromptPurpose.mockResolvedValue("unlock");

      await expect(service.getPassphrase(worker, "required", "example.com", "create")).resolves.toStrictEqual({
        passphrase: "entered passphrase",
        userVerified: true,
      });
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, {
        passkeyPrompt: { rpId: "example.com", purpose: "unlock", ceremony: "create" },
      });
    });

    it("should prompt in the detached QuickAccess for a pick in the in-form menu", async () => {
      expect.assertions(2);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
      PasskeyVerificationModeService.prototype.getPromptPurpose.mockResolvedValue("verify");

      await service.getPassphrase(informMenuWorker, "required", "example.com", "get");

      expect(GetPassphraseService.prototype.promptPassphraseInQuickAccess).toHaveBeenCalledWith({
        passkeyPrompt: { rpId: "example.com", purpose: "verify", ceremony: "get" },
      });
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
    });

    it("should rethrow when the user closes the choice screen", async () => {
      expect.assertions(2);
      const error = new UserAbortsOperationError("The dialog has been closed.");
      PasskeyVerificationModeService.prototype.getPromptPurpose.mockRejectedValue(error);

      await expect(service.getPassphrase(worker, "required", "example.com", "get")).rejects.toBe(error);
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
    });
  });
});
