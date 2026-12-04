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
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import PublicKeyCredentialJsonBuilder from "../../utils/webauthn/publicKeyCredentialJsonBuilder";
import GetOrFindResourcesService from "../resource/getOrFindResourcesService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import WebauthnClientService from "./webauthnClientService";
import CreatePasskeyService from "./createPasskeyService";

describe("CreatePasskeyService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const origin = "https://www.example.com";
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const name = "Example";
  const passphrase = "passphrase";

  /**
   * Make a create request wait for the user, as the policy prepared it.
   * @param {object} data Options fields to override.
   * @returns {object} The prepared request.
   */
  const mockPendingRequest = (data = {}) => {
    const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto(data));
    const preparedRequest = { options, ...WebauthnClientService.prepareCreate(origin, options), origin };
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({ requestType: "create", preparedRequest });
    return preparedRequest;
  };

  /**
   * Make the user see one passkey of example.com with the given credential id.
   * @param {string} credentialId The metadata credential id.
   */
  const mockPasskey = (credentialId) => {
    const passkey = resourcePasskeyDto();
    passkey.metadata.passkey.credential_id = credentialId;
    jest
      .spyOn(GetOrFindResourcesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourcesCollection([passkey]));
  };

  /**
   * Create the passkey with the passphrase the user gave.
   * @param {boolean} [userVerified=false] Whether the user entered the passphrase.
   * @returns {Promise<void>}
   */
  const create = (userVerified = false) =>
    new CreatePasskeyService(account, apiClientOptions, {}).create(pendingRequestId, userVerified, passphrase, name);

  /**
   * The answer the site got.
   * @returns {object}
   */
  const settledAnswer = () => PendingPasskeyRequestService.settle.mock.calls[0][1];

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(PendingPasskeyRequestService, "settle").mockImplementation(() => {});
    jest.spyOn(CreatePasskeyResourceService.prototype, "create").mockResolvedValue();
    jest.spyOn(PasskeyAuthenticatorService, "makeCredential");
    jest
      .spyOn(GetOrFindResourceTypesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourceTypesCollection(resourceTypesCollectionDto()));
    // The user holds no passkey the site excludes.
    mockPasskey("yuDS1TCepE-VXzAgRc2VJw");
  });

  describe("::create", () => {
    it("should save the passkey, then answer the site with its registration", async () => {
      expect.assertions(3);
      const preparedRequest = mockPendingRequest();
      await create();
      const credential = await PasskeyAuthenticatorService.makeCredential.mock.results[0].value;
      expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledWith(
        preparedRequest,
        credential,
        passphrase,
        name,
      );
      expect(settledAnswer()).toMatchObject({
        success: true,
        result: {
          action: "answer",
          credential: {
            id: Base64UrlConvert.toBase64Url(credential.credentialId),
            type: "public-key",
            clientExtensionResults: { credProps: { rk: true } },
          },
        },
      });
      expect(settledAnswer().result.credential.response.attestationObject).toBeTruthy();
    });

    it.each([true, false])("should create the credential with user verification %s", async (userVerified) => {
      expect.assertions(1);
      mockPendingRequest();
      await create(userVerified);
      expect(PasskeyAuthenticatorService.makeCredential).toHaveBeenCalledWith({ rpId: "example.com", userVerified });
    });

    it("should report prf as enabled when the site requests prf", async () => {
      expect.assertions(1);
      mockPendingRequest({ extensions: { credProps: true, prf: {} } });
      await create();
      expect(settledAnswer().result.credential.clientExtensionResults).toStrictEqual({
        credProps: { rk: true },
        prf: { enabled: true },
      });
    });

    it("should answer InvalidStateError without creating a passkey when the site excludes a passkey of the user", async () => {
      expect.assertions(4);
      mockPendingRequest();
      // The excluded credential id of the default options, bytes 0 to 15.
      mockPasskey("AAECAwQFBgcICQoLDA0ODw");
      await expect(create()).rejects.toThrow(PasskeyCredentialExcludedError);
      expect(GetOrFindResourcesService.prototype.getOrFindAll).toHaveBeenCalledWith(passphrase);
      expect(PasskeyAuthenticatorService.makeCredential).not.toHaveBeenCalled();
      expect(settledAnswer()).toStrictEqual({ success: false, result: { name: "InvalidStateError" } });
    });

    it("should not look the passkeys up when the site excludes none", async () => {
      expect.assertions(1);
      mockPendingRequest({ excludeCredentials: [] });
      jest.spyOn(GetOrFindPasskeysService.prototype, "getOrFindByRpId");
      await create();
      expect(GetOrFindPasskeysService.prototype.getOrFindByRpId).not.toHaveBeenCalled();
    });

    it("should keep the request waiting when the API refuses the passkey", async () => {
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
      expect(settledAnswer()).toStrictEqual({ success: false, result: { name: "NotAllowedError" } });
    });

    it("should answer NotAllowedError when the registration of the saved passkey cannot be built", async () => {
      expect.assertions(3);
      mockPendingRequest();
      jest.spyOn(console, "error").mockImplementation(() => {});
      jest.spyOn(PublicKeyCredentialJsonBuilder, "buildRegistrationResponse").mockImplementation(() => {
        throw new Error("Could not encode the attestation.");
      });
      await expect(create()).rejects.toThrow(PasskeyNotRegisteredError);
      expect(CreatePasskeyResourceService.prototype.create).toHaveBeenCalledTimes(1);
      expect(settledAnswer()).toStrictEqual({ success: false, result: { name: "NotAllowedError" } });
    });

    it("should save nothing when the page ended the request while the user answered the dialogs", async () => {
      expect.assertions(3);
      await expect(create()).rejects.toThrow("The passkey request is no longer pending.");
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should save nothing when the page ended the request while the excluded passkeys were looked up", async () => {
      expect.assertions(4);
      mockPendingRequest();
      GetOrFindResourcesService.prototype.getOrFindAll.mockImplementation(async () => {
        PendingPasskeyRequestService.get.mockImplementation(() => {
          throw new Error("The passkey request is no longer pending.");
        });
        return new ResourcesCollection([]);
      });
      await expect(create()).rejects.toThrow("The passkey request is no longer pending.");
      expect(PasskeyAuthenticatorService.makeCredential).not.toHaveBeenCalled();
      expect(CreatePasskeyResourceService.prototype.create).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });
  });
});
