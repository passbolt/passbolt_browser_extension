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
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import AuthenticateWithPasskeyService from "../../service/passkey/authenticateWithPasskeyService";
import PasskeyVerificationModeService from "../../service/passkey/passkeyVerificationModeService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import AuthenticateWithPasskeyController from "./authenticateWithPasskeyController";

describe("AuthenticateWithPasskeyController", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const resourceId = resourcePasskeyDto().id;
  let worker;

  /**
   * Make a get request wait for the user with the given user verification requirement.
   * @param {string} userVerification The requirement of the site.
   */
  const mockPendingRequest = (userVerification = "preferred") => {
    const options = new PasskeyCredentialRequestOptionsEntity(
      defaultPasskeyCredentialRequestOptionsDto({ userVerification }),
    );
    const preparedRequest = { options, rpId: "example.com", clientDataJson: new Uint8Array() };
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({ requestType: "get", preparedRequest });
  };

  /**
   * The controller for the QuickAccess worker.
   * @returns {AuthenticateWithPasskeyController}
   */
  const createController = () => new AuthenticateWithPasskeyController(worker, "request-id", apiClientOptions, account);

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
    jest.spyOn(PasskeyVerificationModeService.prototype, "getPromptPurpose").mockResolvedValue("verify-organisation");
    jest.spyOn(AuthenticateWithPasskeyService.prototype, "authenticate").mockResolvedValue();
  });

  describe("::exec", () => {
    it("should get the passphrase, then sign in with the picked passkey through the authentication service", async () => {
      expect.assertions(1);
      mockPendingRequest();
      await createController().exec(pendingRequestId, resourceId);
      expect(AuthenticateWithPasskeyService.prototype.authenticate).toHaveBeenCalledWith(
        pendingRequestId,
        resourceId,
        "stored passphrase",
        false,
      );
    });

    it("should verify the user with the passkey prompt when the site requires it", async () => {
      expect.assertions(2);
      mockPendingRequest("required");
      await createController().exec(pendingRequestId, resourceId);
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, {
        rpId: "example.com",
        purpose: "verify-organisation",
        ceremony: "get",
      });
      expect(AuthenticateWithPasskeyService.prototype.authenticate).toHaveBeenCalledWith(
        pendingRequestId,
        resourceId,
        "entered passphrase",
        true,
      );
    });

    it("should keep the request waiting without signing in when the user cancels the passphrase", async () => {
      expect.assertions(2);
      mockPendingRequest("required");
      const error = { name: "UserAbortsOperationError", message: "The dialog has been closed." };
      GetPassphraseService.prototype.requestPassphrase.mockRejectedValue(error);
      await expect(createController().exec(pendingRequestId, resourceId)).rejects.toBe(error);
      expect(AuthenticateWithPasskeyService.prototype.authenticate).not.toHaveBeenCalled();
    });

    it("should not ask the passphrase when the request is no longer pending", async () => {
      expect.assertions(3);
      await expect(createController().exec(pendingRequestId, resourceId)).rejects.toThrow(
        "The passkey request is no longer pending.",
      );
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
      expect(AuthenticateWithPasskeyService.prototype.authenticate).not.toHaveBeenCalled();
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
      mockPendingRequest();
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
      mockPendingRequest();
      AuthenticateWithPasskeyService.prototype.authenticate.mockRejectedValue(error);
      await createController()._exec(pendingRequestId, resourceId);
      const [[emittedRequestId, status, emittedError]] = worker.port.emit.mock.calls;
      expect([emittedRequestId, status]).toStrictEqual(["request-id", "ERROR"]);
      expect(JSON.parse(JSON.stringify(emittedError))).toMatchObject({ name: error.name });
    });
  });
});
