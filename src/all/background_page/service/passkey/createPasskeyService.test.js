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
import { ApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import CreatePasskeyService from "./createPasskeyService";

describe("CreatePasskeyService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const name = "Example";
  const passphrase = "passphrase";
  const registration = { id: "credential-id", type: "public-key" };
  const progressService = { finishStep: jest.fn() };

  /**
   * Make a create request wait for the user.
   * @returns {object} The prepared request.
   */
  const mockPendingRequest = () => {
    const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto());
    const preparedRequest = { options, rpId: "example.com", clientDataJson: new Uint8Array() };
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({ requestType: "create", preparedRequest });
    return preparedRequest;
  };

  /**
   * Create the passkey with the passphrase the user gave, without entering it.
   * @returns {Promise<void>}
   */
  const create = () =>
    new CreatePasskeyService(account, apiClientOptions, progressService).create(
      pendingRequestId,
      false,
      passphrase,
      name,
    );

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(PendingPasskeyRequestService, "settle").mockImplementation(() => {});
    jest.spyOn(CreatePasskeyResourceService.prototype, "assertNotExcluded").mockResolvedValue();
    jest.spyOn(CreatePasskeyResourceService.prototype, "create").mockResolvedValue(registration);
  });

  describe("::create", () => {
    it("should register the passkey and answer the site with the registration", async () => {
      expect.assertions(3);
      const preparedRequest = mockPendingRequest();
      await create();
      expect(CreatePasskeyResourceService.prototype.assertNotExcluded).toHaveBeenCalledWith(
        preparedRequest,
        passphrase,
      );
      expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledWith(
        preparedRequest,
        false,
        passphrase,
        name,
      );
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: true,
        result: { action: "answer", credential: registration },
      });
    });

    it("should answer InvalidStateError without creating a passkey when the site excludes a passkey of the user", async () => {
      expect.assertions(3);
      mockPendingRequest();
      const error = new PasskeyCredentialExcludedError();
      CreatePasskeyResourceService.prototype.assertNotExcluded.mockRejectedValue(error);
      await expect(create()).rejects.toBe(error);
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: false,
        result: { name: "InvalidStateError" },
      });
    });

    it("should keep the request waiting when the passkey cannot be saved", async () => {
      expect.assertions(2);
      mockPendingRequest();
      const error = new PassboltApiFetchError("Could not save.");
      CreatePasskeyResourceService.prototype.create.mockRejectedValue(error);
      await expect(create()).rejects.toBe(error);
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should answer NotAllowedError when the passkey may be saved", async () => {
      expect.assertions(2);
      mockPendingRequest();
      const error = new PasskeyNotRegisteredError();
      CreatePasskeyResourceService.prototype.create.mockRejectedValue(error);
      await expect(create()).rejects.toBe(error);
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledWith(pendingRequestId, {
        success: false,
        result: { name: "NotAllowedError" },
      });
    });

    it("should save nothing when the page ended the request while the user answered the dialogs", async () => {
      expect.assertions(3);
      await expect(create()).rejects.toThrow("The passkey request is no longer pending.");
      expect(CreatePasskeyResourceService.prototype.assertNotExcluded).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });
  });
});
