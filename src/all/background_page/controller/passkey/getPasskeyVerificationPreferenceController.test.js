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
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import GetPasskeyVerificationPreferenceController from "./getPasskeyVerificationPreferenceController";

describe("GetPasskeyVerificationPreferenceController", () => {
  let controller, worker;

  beforeEach(() => {
    worker = { port: { emit: jest.fn() } };
    controller = new GetPasskeyVerificationPreferenceController(
      worker,
      "request-id",
      defaultApiClientOptions(),
      new AccountEntity(defaultAccountDto()),
    );
  });

  describe("::exec", () => {
    it("returns the preference of the dedicated service", async () => {
      expect.assertions(1);
      const preference = new PasskeyVerificationPreferenceEntity({ value: "non_strict" });
      jest.spyOn(controller.getOrFindPasskeyVerificationPreferenceService, "getOrFind").mockResolvedValue(preference);

      await expect(controller.exec()).resolves.toBe(preference);
    });
  });

  describe("::_exec", () => {
    it.each([
      ["the preference", new PasskeyVerificationPreferenceEntity({ value: "strict" }), { value: "strict" }],
      ["null when the user has not chosen yet", null, null],
    ])("emits %s", async (_, preference, expected) => {
      expect.assertions(1);
      jest.spyOn(controller.getOrFindPasskeyVerificationPreferenceService, "getOrFind").mockResolvedValue(preference);

      await controller._exec();

      expect(JSON.parse(JSON.stringify(worker.port.emit.mock.calls[0]))).toEqual(["request-id", "SUCCESS", expected]);
    });
  });
});
