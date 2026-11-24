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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import UserAbortsOperationError from "../../error/userAbortsOperationError";
import VerifyOrTrustMetadataKeyService from "../../service/metadata/verifyOrTrustMetadataKeyService";
import CreatePasskeyResourceService from "../../service/passkey/createPasskeyResourceService";
import PasskeyAuthenticatorService from "../../service/passkey/passkeyAuthenticatorService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import GetPassphraseService from "../../service/passphrase/getPassphraseService";
import PasskeyVerificationModeService from "../../service/passkey/passkeyVerificationModeService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import CreatePasskeyController from "./createPasskeyController";

describe("CreatePasskeyController", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const name = "Example";
  const credential = { credentialId: new Uint8Array([1, 2, 3]) };
  const registration = { id: "credential-id", type: "public-key" };
  let worker;

  /**
   * Make a create request wait for the user with the given user verification requirement.
   * @param {string} userVerification The requirement of the site.
   * @returns {object} The prepared request.
   */
  const mockPendingRequest = (userVerification = "preferred") => {
    const options = new PasskeyCredentialCreationOptionsEntity(
      defaultPasskeyCredentialCreationOptionsDto({ authenticatorSelection: { userVerification } }),
    );
    const preparedRequest = { options, rpId: "example.com", clientDataJson: new Uint8Array() };
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({ requestType: "create", preparedRequest });
    return preparedRequest;
  };

  /**
   * The controller for the QuickAccess worker.
   * @returns {CreatePasskeyController}
   */
  const createController = () => new CreatePasskeyController(worker, "request-id", apiClientOptions, account);

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(PendingPasskeyRequestService, "settle").mockImplementation(() => {});
    jest.spyOn(CreatePasskeyResourceService.prototype, "assertNotExcluded").mockResolvedValue();
    jest.spyOn(CreatePasskeyResourceService.prototype, "create").mockResolvedValue(credential);
    jest.spyOn(CreatePasskeyResourceService.prototype, "buildRegistrationResponse").mockResolvedValue(registration);
    jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
    jest.spyOn(PasskeyVerificationModeService.prototype, "getPromptPurpose").mockResolvedValue("verify-organisation");
    jest.spyOn(VerifyOrTrustMetadataKeyService.prototype, "verifyTrustedOrTrustNewMetadataKey").mockResolvedValue();
  });

  describe("::exec", () => {
    it("should register the passkey and answer the site with the registration", async () => {
      expect.assertions(4);
      const preparedRequest = mockPendingRequest();
      await createController().exec(pendingRequestId, name);
      expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledWith(
        preparedRequest,
        false,
        "stored passphrase",
        name,
      );
      expect(CreatePasskeyResourceService.prototype.buildRegistrationResponse).toHaveBeenCalledWith(
        preparedRequest,
        credential,
      );
      expect(VerifyOrTrustMetadataKeyService.prototype.verifyTrustedOrTrustNewMetadataKey).toHaveBeenCalledWith(
        "stored passphrase",
      );
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: true,
        result: { action: "answer", credential: registration },
      });
    });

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
        expect.assertions(2);
        PassphraseStorageService.get.mockResolvedValue(storedPassphrase);
        const preparedRequest = mockPendingRequest(userVerification);
        await createController().exec(pendingRequestId, name);
        expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledWith(
          preparedRequest,
          userVerified,
          passphrase,
          name,
        );
        expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledTimes(
          passphrase === "entered passphrase" ? 1 : 0,
        );
      },
    );

    it("should prompt with the passkey registration variant when the site requires verification", async () => {
      expect.assertions(1);
      mockPendingRequest("required");
      await createController().exec(pendingRequestId, name);
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, {
        passkeyPrompt: { rpId: "example.com", purpose: "verify-organisation", ceremony: "create" },
      });
    });

    it("should answer InvalidStateError without creating a passkey when the site excludes a passkey of the user", async () => {
      expect.assertions(4);
      const preparedRequest = mockPendingRequest();
      const error = new PasskeyCredentialExcludedError();
      CreatePasskeyResourceService.prototype.assertNotExcluded.mockRejectedValue(error);
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(CreatePasskeyResourceService.prototype.assertNotExcluded).toHaveBeenCalledWith(
        preparedRequest,
        "stored passphrase",
      );
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: false,
        result: { name: "InvalidStateError" },
      });
    });

    it("should look the excluded passkeys up with the passphrase the user entered", async () => {
      expect.assertions(1);
      PassphraseStorageService.get.mockResolvedValue(null);
      const preparedRequest = mockPendingRequest();
      await createController().exec(pendingRequestId, name);
      expect(CreatePasskeyResourceService.prototype.assertNotExcluded).toHaveBeenCalledWith(
        preparedRequest,
        "entered passphrase",
      );
    });

    it("should save nothing when the page ended the request while the user answered the dialogs", async () => {
      expect.assertions(2);
      const preparedRequest = mockPendingRequest();
      const error = new Error("The passkey request is no longer pending.");
      PendingPasskeyRequestService.get
        .mockReturnValueOnce({ requestType: "create", preparedRequest })
        .mockImplementationOnce(() => {
          throw error;
        });
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
    });

    it("should keep the request waiting without creating a passkey when the user cancels the passphrase", async () => {
      expect.assertions(3);
      mockPendingRequest("required");
      const error = new UserAbortsOperationError("The dialog has been closed.");
      GetPassphraseService.prototype.requestPassphrase.mockRejectedValue(error);
      jest.spyOn(PasskeyAuthenticatorService, "makeCredential");
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(PasskeyAuthenticatorService.makeCredential).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should keep the request waiting when QuickAccess reports the cancel as a plain object", async () => {
      expect.assertions(2);
      mockPendingRequest("required");
      const error = { name: "UserAbortsOperationError", message: "The dialog has been closed." };
      GetPassphraseService.prototype.requestPassphrase.mockRejectedValue(error);
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should keep the request waiting when the passkey cannot be saved", async () => {
      expect.assertions(3);
      mockPendingRequest();
      const error = new PassboltApiFetchError("Could not save.");
      CreatePasskeyResourceService.prototype.create.mockRejectedValue(error);
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(CreatePasskeyResourceService.prototype.buildRegistrationResponse).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should answer NotAllowedError when the passkey may be saved", async () => {
      expect.assertions(2);
      mockPendingRequest();
      const error = new PasskeyNotRegisteredError("The passkey may be saved in passbolt.");
      CreatePasskeyResourceService.prototype.create.mockRejectedValue(error);
      await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: false,
        result: { name: "NotAllowedError" },
      });
    });

    it("should answer NotAllowedError when the registration of the saved passkey cannot be built", async () => {
      expect.assertions(2);
      mockPendingRequest();
      CreatePasskeyResourceService.prototype.buildRegistrationResponse.mockRejectedValue(new Error("No PRF key."));
      await expect(createController().exec(pendingRequestId, name)).rejects.toThrow(PasskeyNotRegisteredError);
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: false,
        result: { name: "NotAllowedError" },
      });
    });

    it("should do nothing when the request is no longer pending", async () => {
      expect.assertions(3);
      jest.restoreAllMocks();
      jest.spyOn(PendingPasskeyRequestService, "settle");
      jest.spyOn(CreatePasskeyResourceService.prototype, "assertNotExcluded");
      await expect(createController().exec(pendingRequestId, name)).rejects.toThrow(
        "The passkey request is no longer pending.",
      );
      expect(CreatePasskeyResourceService.prototype.assertNotExcluded).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should refuse a request id that is not a uuid", async () => {
      expect.assertions(1);
      await expect(createController().exec("not-a-uuid", name)).rejects.toThrow(
        "The given parameter is not a valid UUID",
      );
    });

    it("should save the passkey with an empty name when the user cleared it", async () => {
      expect.assertions(1);
      const preparedRequest = mockPendingRequest();
      await createController().exec(pendingRequestId, "");
      expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledWith(
        preparedRequest,
        false,
        "stored passphrase",
        "",
      );
    });

    it("should refuse a name that is not a string", async () => {
      expect.assertions(2);
      mockPendingRequest();
      await expect(createController().exec(pendingRequestId)).rejects.toThrow(
        "The given parameter is not a valid string",
      );
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
    });
  });

  describe("::_exec", () => {
    it("should tell QuickAccess the passkey is saved", async () => {
      expect.assertions(1);
      mockPendingRequest();
      await createController()._exec(pendingRequestId, name);
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "SUCCESS");
    });

    it("should tell QuickAccess the passkey is already saved, by the error name", async () => {
      expect.assertions(1);
      mockPendingRequest();
      CreatePasskeyResourceService.prototype.assertNotExcluded.mockRejectedValue(new PasskeyCredentialExcludedError());
      await createController()._exec(pendingRequestId, name);
      const emittedError = worker.port.emit.mock.calls[0][2];
      expect(JSON.parse(JSON.stringify(emittedError))).toMatchObject({ name: "PasskeyCredentialExcludedError" });
    });

    it("should tell QuickAccess the site could not register the saved passkey, by the error name", async () => {
      expect.assertions(1);
      mockPendingRequest();
      CreatePasskeyResourceService.prototype.buildRegistrationResponse.mockRejectedValue(new Error("No PRF key."));
      await createController()._exec(pendingRequestId, name);
      const emittedError = worker.port.emit.mock.calls[0][2];
      expect(JSON.parse(JSON.stringify(emittedError))).toMatchObject({ name: "PasskeyNotRegisteredError" });
    });
  });
});
