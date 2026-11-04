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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetPassphraseService from "../passphrase/getPassphraseService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import PasskeyUserVerificationService from "./passkeyUserVerificationService";

describe("PasskeyUserVerificationService", () => {
  const worker = { port: { emit: jest.fn() } };
  const service = new PasskeyUserVerificationService(new AccountEntity(defaultAccountDto()));

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
  });

  describe("::getPassphrase", () => {
    it.each([
      ["required", "stored passphrase", "entered passphrase", true],
      ["required", null, "entered passphrase", true],
      ["preferred", "stored passphrase", "stored passphrase", false],
      ["preferred", null, "entered passphrase", true],
      ["discouraged", "stored passphrase", "stored passphrase", false],
      ["discouraged", null, "entered passphrase", false],
    ])(
      "should verify the user only when they enter the passphrase: %s, stored passphrase %s",
      async (userVerification, storedPassphrase, passphrase, userVerified) => {
        expect.assertions(1);
        jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(storedPassphrase);
        await expect(service.getPassphrase(worker, userVerification)).resolves.toStrictEqual({
          passphrase,
          userVerified,
        });
      },
    );

    it("should prompt in the detached QuickAccess for a pick in the in-form menu, even with a remembered passphrase when the site requires verification", async () => {
      expect.assertions(3);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
      jest
        .spyOn(GetPassphraseService.prototype, "promptPassphraseInQuickAccess")
        .mockResolvedValue("entered passphrase");
      const informMenuWorker = { name: InformMenuPagemod.appName, port: { emit: jest.fn() } };
      await expect(service.getPassphrase(informMenuWorker, "required")).resolves.toStrictEqual({
        passphrase: "entered passphrase",
        userVerified: true,
      });
      expect(GetPassphraseService.prototype.promptPassphraseInQuickAccess).toHaveBeenCalledTimes(1);
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
    });

    it("should prompt in the given worker", async () => {
      expect.assertions(1);
      jest.spyOn(PassphraseStorageService, "get").mockResolvedValue(null);
      await service.getPassphrase(worker, "preferred");
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker);
    });
  });
});
