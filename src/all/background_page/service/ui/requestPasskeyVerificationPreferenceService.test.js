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
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import RequestInQuickAccessService from "./requestInQuickAccessService";
import RequestPasskeyVerificationPreferenceService from "./requestPasskeyVerificationPreferenceService";

describe("RequestPasskeyVerificationPreferenceService", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  describe("::request", () => {
    it("asks QuickAccess for the preference on its own port", async () => {
      expect.assertions(2);
      const worker = { port: { request: jest.fn().mockResolvedValue("non_strict") } };

      await expect(RequestPasskeyVerificationPreferenceService.request(worker, "example.com")).resolves.toEqual(
        "non_strict",
      );
      expect(worker.port.request).toHaveBeenCalledWith("passbolt.passkey.request-verification-preference", {
        rpId: "example.com",
      });
    });

    it("opens QuickAccess for the preference after a pick in the in-form menu", async () => {
      expect.assertions(2);
      const informMenuWorker = { name: InformMenuPagemod.appName, port: { request: jest.fn() } };
      jest.spyOn(RequestInQuickAccessService, "request").mockResolvedValue("strict");

      await expect(
        RequestPasskeyVerificationPreferenceService.request(informMenuWorker, "example.com"),
      ).resolves.toEqual("strict");
      expect(RequestInQuickAccessService.request).toHaveBeenCalledWith("passkey-verification-preference", [
        { name: "passkeyRpId", value: "example.com" },
      ]);
    });
  });
});
