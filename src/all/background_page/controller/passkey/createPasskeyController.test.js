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
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import UserAbortsOperationError from "../../error/userAbortsOperationError";
import VerifyOrTrustMetadataKeyService from "../../service/metadata/verifyOrTrustMetadataKeyService";
import CreatePasskeyService from "../../service/passkey/createPasskeyService";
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
  let worker;

  /**
   * Make a create request wait for the user with the given user verification requirement.
   * @param {string} userVerification The requirement of the site.
   */
  const mockPendingRequest = (userVerification = "preferred") => {
    const options = new PasskeyCredentialCreationOptionsEntity(
      defaultPasskeyCredentialCreationOptionsDto({ authenticatorSelection: { userVerification } }),
    );
    const preparedRequest = { options, rpId: "example.com", clientDataJson: new Uint8Array() };
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({ requestType: "create", preparedRequest });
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
    jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
    jest.spyOn(PasskeyVerificationModeService.prototype, "getPromptPurpose").mockResolvedValue("verify-organisation");
    jest.spyOn(VerifyOrTrustMetadataKeyService.prototype, "verifyTrustedOrTrustNewMetadataKey").mockResolvedValue();
    jest.spyOn(CreatePasskeyService.prototype, "create").mockResolvedValue();
  });

  describe("::exec", () => {
    it("should trust the metadata key, then register the passkey through the create service", async () => {
      expect.assertions(2);
      mockPendingRequest();
      await createController().exec(pendingRequestId, name);
      expect(VerifyOrTrustMetadataKeyService.prototype.verifyTrustedOrTrustNewMetadataKey).toHaveBeenCalledWith(
        "stored passphrase",
      );
      expect(CreatePasskeyService.prototype.create).toHaveBeenCalledWith(
        pendingRequestId,
        false,
        "stored passphrase",
        name,
      );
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
        mockPendingRequest(userVerification);
        await createController().exec(pendingRequestId, name);
        expect(CreatePasskeyService.prototype.create).toHaveBeenCalledWith(
          pendingRequestId,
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
        rpId: "example.com",
        purpose: "verify-organisation",
        ceremony: "create",
      });
    });

    it("should register the passkey with an empty name when the user cleared it", async () => {
      expect.assertions(1);
      mockPendingRequest();
      await createController().exec(pendingRequestId, "");
      expect(CreatePasskeyService.prototype.create).toHaveBeenCalledWith(
        pendingRequestId,
        false,
        "stored passphrase",
        "",
      );
    });

    it.each([
      ["an error", new UserAbortsOperationError("The dialog has been closed.")],
      ["a plain object, as QuickAccess reports it", { name: "UserAbortsOperationError", message: "Closed." }],
    ])(
      "should keep the request waiting without registering when the user cancels the passphrase, as %s",
      async (_, error) => {
        expect.assertions(3);
        mockPendingRequest("required");
        GetPassphraseService.prototype.requestPassphrase.mockRejectedValue(error);
        await expect(createController().exec(pendingRequestId, name)).rejects.toBe(error);
        expect(VerifyOrTrustMetadataKeyService.prototype.verifyTrustedOrTrustNewMetadataKey).not.toHaveBeenCalled();
        expect(CreatePasskeyService.prototype.create).not.toHaveBeenCalled();
      },
    );

    it("should not ask the passphrase when the request is no longer pending", async () => {
      expect.assertions(3);
      await expect(createController().exec(pendingRequestId, name)).rejects.toThrow(
        "The passkey request is no longer pending.",
      );
      expect(GetPassphraseService.prototype.requestPassphrase).not.toHaveBeenCalled();
      expect(CreatePasskeyService.prototype.create).not.toHaveBeenCalled();
    });

    it("should refuse a request id that is not a uuid, without registering", async () => {
      expect.assertions(2);
      await expect(createController().exec("not-a-uuid", name)).rejects.toThrow(
        "The given parameter is not a valid UUID",
      );
      expect(CreatePasskeyService.prototype.create).not.toHaveBeenCalled();
    });

    it("should refuse a name that is not a string, without registering", async () => {
      expect.assertions(2);
      await expect(createController().exec(pendingRequestId)).rejects.toThrow(
        "The given parameter is not a valid string",
      );
      expect(CreatePasskeyService.prototype.create).not.toHaveBeenCalled();
    });
  });

  describe("::_exec", () => {
    it("should tell QuickAccess the passkey is saved", async () => {
      expect.assertions(1);
      mockPendingRequest();
      await createController()._exec(pendingRequestId, name);
      expect(worker.port.emit).toHaveBeenCalledWith("request-id", "SUCCESS");
    });

    it.each([
      ["the passkey is already saved", new PasskeyCredentialExcludedError()],
      ["the site could not register the saved passkey", new PasskeyNotRegisteredError()],
    ])("should tell QuickAccess %s, by the error name", async (_, error) => {
      expect.assertions(2);
      mockPendingRequest();
      CreatePasskeyService.prototype.create.mockRejectedValue(error);
      await createController()._exec(pendingRequestId, name);
      const [[emittedRequestId, status, emittedError]] = worker.port.emit.mock.calls;
      expect([emittedRequestId, status]).toStrictEqual(["request-id", "ERROR"]);
      expect(JSON.parse(JSON.stringify(emittedError))).toMatchObject({ name: error.name });
    });
  });
});
