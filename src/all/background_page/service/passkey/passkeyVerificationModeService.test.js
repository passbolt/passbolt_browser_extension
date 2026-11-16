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
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import {
  defaultProSiteSettings,
  passkeyUserChoiceSiteSettings,
} from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import UserAbortsOperationError from "../../error/userAbortsOperationError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetOrFindSiteSettingsService from "../siteSettings/getOrFindSiteSettingsService";
import RequestInQuickAccessService from "../ui/requestInQuickAccessService";
import GetOrFindPasskeyVerificationPreferenceService from "./getOrFindPasskeyVerificationPreferenceService";
import UpdatePasskeyVerificationPreferenceService from "./updatePasskeyVerificationPreferenceService";
import PasskeyVerificationModeService from "./passkeyVerificationModeService";

describe("PasskeyVerificationModeService", () => {
  let worker;
  const informMenuWorker = { name: InformMenuPagemod.appName, port: { request: jest.fn() } };
  const service = new PasskeyVerificationModeService(new AccountEntity(defaultAccountDto()), defaultApiClientOptions());

  beforeEach(() => {
    jest.restoreAllMocks();
    worker = { port: { request: jest.fn() } };
    jest
      .spyOn(GetOrFindSiteSettingsService.prototype, "getOrFind")
      .mockResolvedValue(new SiteSettingsEntity(passkeyUserChoiceSiteSettings()));
    jest.spyOn(GetOrFindPasskeyVerificationPreferenceService.prototype, "getOrFind").mockResolvedValue(null);
    jest
      .spyOn(UpdatePasskeyVerificationPreferenceService.prototype, "update")
      .mockImplementation(async (preference) => preference);
    jest.spyOn(RequestInQuickAccessService, "request");
  });

  describe("::getPromptPurpose", () => {
    it.each([
      ["a strict policy", new SiteSettingsEntity(defaultProSiteSettings())],
      ["no site settings", null],
    ])("enforces the organisation verification with %s, whatever the preference", async (_, siteSettings) => {
      expect.assertions(2);
      GetOrFindSiteSettingsService.prototype.getOrFind.mockResolvedValue(siteSettings);
      GetOrFindPasskeyVerificationPreferenceService.prototype.getOrFind.mockResolvedValue(
        new PasskeyVerificationPreferenceEntity({ value: "non_strict" }),
      );

      await expect(service.getPromptPurpose(worker, "example.com")).resolves.toEqual("verify-organisation");
      expect(GetOrFindPasskeyVerificationPreferenceService.prototype.getOrFind).not.toHaveBeenCalled();
    });

    it.each([
      ["strict", "verify"],
      ["non_strict", "unlock"],
    ])("follows the saved %s preference when the policy lets users choose", async (value, purpose) => {
      expect.assertions(2);
      GetOrFindPasskeyVerificationPreferenceService.prototype.getOrFind.mockResolvedValue(
        new PasskeyVerificationPreferenceEntity({ value }),
      );

      await expect(service.getPromptPurpose(worker, "example.com")).resolves.toEqual(purpose);
      expect(worker.port.request).not.toHaveBeenCalled();
    });

    it("asks QuickAccess for the preference the first time and saves it", async () => {
      expect.assertions(3);
      worker.port.request.mockResolvedValue("non_strict");

      await expect(service.getPromptPurpose(worker, "example.com")).resolves.toEqual("unlock");
      expect(worker.port.request).toHaveBeenCalledWith("passbolt.passkey.request-verification-preference", {
        rpId: "example.com",
      });
      expect(UpdatePasskeyVerificationPreferenceService.prototype.update).toHaveBeenCalledWith(
        new PasskeyVerificationPreferenceEntity({ value: "non_strict" }),
      );
    });

    it("opens QuickAccess for the preference after a pick in the in-form menu", async () => {
      expect.assertions(2);
      RequestInQuickAccessService.request.mockResolvedValue("strict");

      await expect(service.getPromptPurpose(informMenuWorker, "example.com")).resolves.toEqual("verify");
      expect(RequestInQuickAccessService.request).toHaveBeenCalledWith("passkey-verification-preference", [
        { name: "passkeyRpId", value: "example.com" },
      ]);
    });

    it("saves nothing when the user closes the choice screen", async () => {
      expect.assertions(2);
      const error = new UserAbortsOperationError("The dialog has been closed.");
      worker.port.request.mockRejectedValue(error);

      await expect(service.getPromptPurpose(worker, "example.com")).rejects.toBe(error);
      expect(UpdatePasskeyVerificationPreferenceService.prototype.update).not.toHaveBeenCalled();
    });
  });
});
