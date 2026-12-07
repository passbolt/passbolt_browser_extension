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
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import UpdatePasskeyVerificationPreferenceController from "./updatePasskeyVerificationPreferenceController";

describe("UpdatePasskeyVerificationPreferenceController", () => {
  let controller;

  beforeEach(() => {
    controller = new UpdatePasskeyVerificationPreferenceController(
      null,
      null,
      defaultApiClientOptions(),
      new AccountEntity(defaultAccountDto()),
    );
  });

  describe("::exec", () => {
    it("saves the preference through the dedicated service", async () => {
      expect.assertions(2);
      const preference = new PasskeyVerificationPreferenceEntity({ value: "non_strict" });
      jest.spyOn(controller.updatePasskeyVerificationPreferenceService, "update").mockResolvedValue(preference);

      await expect(controller.exec({ value: "non_strict" })).resolves.toBe(preference);
      expect(controller.updatePasskeyVerificationPreferenceService.update).toHaveBeenCalledWith(preference);
    });

    it("throws without saving if the preference does not validate", async () => {
      expect.assertions(2);
      jest.spyOn(controller.updatePasskeyVerificationPreferenceService, "update");

      await expect(controller.exec({ value: "sometimes" })).rejects.toThrow(EntityValidationError);
      expect(controller.updatePasskeyVerificationPreferenceService.update).not.toHaveBeenCalled();
    });
  });
});
