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
import { ApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AuthenticateWithPasskeyService from "../../service/passkey/authenticateWithPasskeyService";
import AuthenticateWithPasskeyController from "./authenticateWithPasskeyController";

describe("AuthenticateWithPasskeyController", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const resourceId = resourcePasskeyDto().id;
  let worker;

  /**
   * The controller for the QuickAccess worker.
   * @returns {AuthenticateWithPasskeyController}
   */
  const createController = () => new AuthenticateWithPasskeyController(worker, "request-id", apiClientOptions, account);

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(AuthenticateWithPasskeyService.prototype, "authenticate").mockResolvedValue();
  });

  describe("::exec", () => {
    it("should sign in with the picked passkey through the authentication service", async () => {
      expect.assertions(1);
      await createController().exec(pendingRequestId, resourceId);
      expect(AuthenticateWithPasskeyService.prototype.authenticate).toHaveBeenCalledWith(
        worker,
        pendingRequestId,
        resourceId,
      );
    });

    it.each([
      ["request id", "not-a-uuid", "d57c10f5-639d-5160-9c81-8a0c6c4ec856"],
      ["resource id", "d57c10f5-639d-5160-9c81-8a0c6c4ec856", "not-a-uuid"],
    ])("should refuse a %s that is not a uuid, without signing in", async (_, requestId, passkeyId) => {
      expect.assertions(2);
      await expect(createController().exec(requestId, passkeyId)).rejects.toThrow(
        "The given parameter is not a valid UUID",
      );
      expect(AuthenticateWithPasskeyService.prototype.authenticate).not.toHaveBeenCalled();
    });
  });

  describe("::_exec", () => {
    it("should tell QuickAccess the site is signed in", async () => {
      expect.assertions(1);
      await createController()._exec(pendingRequestId, resourceId);
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "SUCCESS");
    });

    it.each([
      [
        "the user cancelled the passphrase",
        { name: "UserAbortsOperationError", message: "The dialog has been closed." },
      ],
      ["the passkey could not be used", new PasskeyCredentialUnavailableError()],
    ])("should tell QuickAccess %s, by the error name", async (_, error) => {
      expect.assertions(2);
      AuthenticateWithPasskeyService.prototype.authenticate.mockRejectedValue(error);
      await createController()._exec(pendingRequestId, resourceId);
      const [[emittedRequestId, status, emittedError]] = worker.port.emit.mock.calls;
      expect([emittedRequestId, status]).toStrictEqual(["request-id", "ERROR"]);
      expect(JSON.parse(JSON.stringify(emittedError))).toMatchObject({ name: error.name });
    });
  });
});
