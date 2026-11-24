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
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import PassboltServiceUnavailableError from "passbolt-styleguide/src/shared/lib/Error/PassboltServiceUnavailableError";
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import { TEST_RESOURCE_TYPE_V5_PASSKEY } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity.test.data";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import ResourceEntity from "../../model/entity/resource/resourceEntity";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import ResourceCreateService from "../resource/create/resourceCreateService";
import GetOrFindResourcesService from "../resource/getOrFindResourcesService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import WebauthnClientService from "./webauthnClientService";

describe("CreatePasskeyResourceService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const origin = "https://www.example.com";

  /**
   * A create request as the policy prepared it.
   * @param {object} data Options fields to override.
   * @returns {{options: PasskeyCredentialCreationOptionsEntity, rpId: string, clientDataJson: Uint8Array, origin: string}}
   */
  const preparedCreateRequest = (data = {}) => {
    const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto(data));
    return { options, ...WebauthnClientService.prepareCreate(origin, options), origin };
  };

  /**
   * The service, with a mocked progress service.
   * @returns {CreatePasskeyResourceService}
   */
  const createService = () => new CreatePasskeyResourceService(account, apiClientOptions, {});

  beforeEach(() => {
    jest.restoreAllMocks();
    jest
      .spyOn(GetOrFindResourceTypesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourceTypesCollection(resourceTypesCollectionDto()));
    jest.spyOn(ResourceCreateService.prototype, "create").mockImplementation(async (resourceDto) => resourceDto);
  });

  describe("::assertNotExcluded", () => {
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

    it("should refuse when the site excludes a passkey of the user for this site", async () => {
      expect.assertions(2);
      // The excluded credential id of the default options, bytes 0 to 15.
      mockPasskey("AAECAwQFBgcICQoLDA0ODw");
      await expect(createService().assertNotExcluded(preparedCreateRequest(), "passphrase")).rejects.toThrow(
        PasskeyCredentialExcludedError,
      );
      expect(GetOrFindResourcesService.prototype.getOrFindAll).toHaveBeenCalledWith("passphrase");
    });

    it("should accept when no passkey of the user is excluded", async () => {
      expect.assertions(1);
      mockPasskey("yuDS1TCepE-VXzAgRc2VJw");
      await expect(createService().assertNotExcluded(preparedCreateRequest())).resolves.toBeUndefined();
    });

    it("should not look the passkeys up when the site excludes none", async () => {
      expect.assertions(2);
      jest.spyOn(GetOrFindPasskeysService.prototype, "getOrFindByRpId");
      await expect(
        createService().assertNotExcluded(preparedCreateRequest({ excludeCredentials: [] })),
      ).resolves.toBeUndefined();
      expect(GetOrFindPasskeysService.prototype.getOrFindByRpId).not.toHaveBeenCalled();
    });
  });

  describe("::getNames", () => {
    it("should give the site name, the user name and the display name the site gave", () => {
      expect.assertions(1);
      const { options, rpId } = preparedCreateRequest();
      expect(CreatePasskeyResourceService.getNames(options, rpId)).toStrictEqual({
        name: "Example",
        username: "ada@example.com",
        displayName: "Ada Lovelace",
      });
    });

    it("should name the passkey after the rp id when the site gives no name", () => {
      expect.assertions(1);
      const { options, rpId } = preparedCreateRequest({ rp: { id: "example.com", name: "" } });
      expect(CreatePasskeyResourceService.getNames(options, rpId).name).toStrictEqual("example.com");
    });
  });

  describe("::create", () => {
    it("should save the passkey in the root folder and give its credential", async () => {
      expect.assertions(4);
      const credential = await createService().create(preparedCreateRequest(), true, "passphrase", "Example");
      const credentialId = Base64UrlConvert.toBase64Url(credential.credentialId);
      const [resourceDto, secretDto, passphrase] = ResourceCreateService.prototype.create.mock.calls[0];
      expect(resourceDto).toStrictEqual({
        resource_type_id: TEST_RESOURCE_TYPE_V5_PASSKEY,
        folder_parent_id: null,
        metadata: {
          object_type: "PASSBOLT_RESOURCE_METADATA",
          resource_type_id: TEST_RESOURCE_TYPE_V5_PASSKEY,
          name: "Example",
          username: "ada@example.com",
          uris: ["https://www.example.com"],
          passkey: {
            rp_id: "example.com",
            credential_id: credentialId,
            user_handle: "dXNlci1oYW5kbGUtMQ",
            prf_support: true,
          },
        },
      });
      expect(secretDto).toStrictEqual({
        object_type: "PASSBOLT_SECRET_DATA",
        resource_type_slug: "v5-passkey",
        username: "ada@example.com",
        passkey: {
          rp_id: "example.com",
          credential_id: credentialId,
          algorithm: -7,
          private_key: expect.any(String),
          user_display_name: "Ada Lovelace",
          hmac_credentials: {
            algorithm: "hmac-sha256",
            cred_with_uv: expect.any(String),
            cred_without_uv: expect.any(String),
          },
        },
      });
      expect(passphrase).toStrictEqual("passphrase");
      expect(credential.privateKey).toBeDefined();
    });

    it("should save a resource and a secret their entities accept", async () => {
      expect.assertions(2);
      await createService().create(preparedCreateRequest(), true, "passphrase", "Example");
      const [resourceDto, secretDto] = ResourceCreateService.prototype.create.mock.calls[0];
      expect(() => new ResourceEntity(resourceDto)).not.toThrow();
      expect(() => new SecretDataV5PasskeyEntity(secretDto)).not.toThrow();
    });

    it.each([true, false])("should create the credential with user verification %s", async (userVerified) => {
      expect.assertions(1);
      jest.spyOn(PasskeyAuthenticatorService, "makeCredential");
      await createService().create(preparedCreateRequest(), userVerified, "passphrase", "Example");
      expect(PasskeyAuthenticatorService.makeCredential).toHaveBeenCalledWith({
        rpId: "example.com",
        userVerified,
      });
    });

    it.each(["Work account", ""])("should save the passkey with the name the user chose: %j", async (name) => {
      expect.assertions(1);
      await createService().create(preparedCreateRequest(), true, "passphrase", name);
      expect(ResourceCreateService.prototype.create.mock.calls[0][0].metadata.name).toStrictEqual(name);
    });

    it("should give the refusal of the API, as nothing was saved", async () => {
      expect.assertions(1);
      const error = new PassboltApiFetchError("Could not validate resource data.");
      ResourceCreateService.prototype.create.mockRejectedValue(error);
      await expect(createService().create(preparedCreateRequest(), true, "passphrase", "Example")).rejects.toBe(error);
    });

    it.each([
      ["the server cannot be reached", new PassboltServiceUnavailableError("Unable to reach the server.")],
      ["a later step fails", new Error("Could not cache the resource.")],
    ])("should tell the passkey may be saved when %s", async (_, error) => {
      expect.assertions(2);
      jest.spyOn(console, "error").mockImplementation(() => {});
      ResourceCreateService.prototype.create.mockRejectedValue(error);
      const promise = createService().create(preparedCreateRequest(), true, "passphrase", "Example");
      await expect(promise).rejects.toThrow(PasskeyNotRegisteredError);
      await expect(promise).rejects.toThrow("The passkey may be saved in passbolt");
    });
  });

  describe("::buildRegistrationResponse", () => {
    /**
     * Create the credential of a request, as create saves it.
     * @param {object} request The prepared request.
     * @returns {Promise<object>}
     */
    const createCredential = (request) => createService().create(request, true, "passphrase", "Example");

    it("should answer with the registration of the saved credential", async () => {
      expect.assertions(2);
      const request = preparedCreateRequest();
      const credential = await createCredential(request);
      const response = await createService().buildRegistrationResponse(request, credential);
      expect(response.id).toStrictEqual(Base64UrlConvert.toBase64Url(credential.credentialId));
      expect(response.clientExtensionResults).toStrictEqual({ credProps: { rk: true } });
    });

    it("should report prf as enabled when the site requests prf", async () => {
      expect.assertions(1);
      const request = preparedCreateRequest({ extensions: { credProps: true, prf: {} } });
      const credential = await createCredential(request);
      const response = await createService().buildRegistrationResponse(request, credential);
      expect(response.clientExtensionResults).toStrictEqual({ credProps: { rk: true }, prf: { enabled: true } });
    });
  });
});
