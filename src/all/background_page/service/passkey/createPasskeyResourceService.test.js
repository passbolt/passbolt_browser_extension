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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import ResourceEntity from "../../model/entity/resource/resourceEntity";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import ResourceCreateService from "../resource/create/resourceCreateService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import WebauthnClientService from "./webauthnClientService";

describe("CreatePasskeyResourceService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const origin = "https://www.example.com";
  let credential;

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

  beforeEach(async () => {
    jest.restoreAllMocks();
    jest
      .spyOn(GetOrFindResourceTypesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourceTypesCollection(resourceTypesCollectionDto()));
    jest.spyOn(ResourceCreateService.prototype, "create").mockImplementation(async (resourceDto) => resourceDto);
    credential = await PasskeyAuthenticatorService.makeCredential({ rpId: "example.com", userVerified: true });
  });

  describe("::create", () => {
    it("should save the passkey in the root folder, its metadata bound to its secret", async () => {
      expect.assertions(3);
      await createService().create(preparedCreateRequest(), credential, "passphrase", "Example");
      const [resourceDto, secretDto, passphrase] = ResourceCreateService.prototype.create.mock.calls[0];
      const credentialId = Base64UrlConvert.toBase64Url(credential.credentialId);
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
          private_key: Base64UrlConvert.toBase64Url(credential.privateKey),
          user_display_name: "Ada Lovelace",
          hmac_credentials: {
            algorithm: "hmac-sha256",
            cred_with_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithUv),
            cred_without_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithoutUv),
          },
        },
      });
      expect(passphrase).toStrictEqual("passphrase");
    });

    it("should save a resource and a secret their entities accept", async () => {
      expect.assertions(2);
      await createService().create(preparedCreateRequest(), credential, "passphrase", "Example");
      const [resourceDto, secretDto] = ResourceCreateService.prototype.create.mock.calls[0];
      expect(() => new ResourceEntity(resourceDto)).not.toThrow();
      expect(() => new SecretDataV5PasskeyEntity(secretDto)).not.toThrow();
    });

    it.each(["Work account", ""])("should save the passkey with the name the user chose: %j", async (name) => {
      expect.assertions(1);
      await createService().create(preparedCreateRequest(), credential, "passphrase", name);
      expect(ResourceCreateService.prototype.create.mock.calls[0][0].metadata.name).toStrictEqual(name);
    });

    it("should give the refusal of the API, as nothing was saved", async () => {
      expect.assertions(1);
      const error = new PassboltApiFetchError("Could not validate resource data.");
      ResourceCreateService.prototype.create.mockRejectedValue(error);
      await expect(createService().create(preparedCreateRequest(), credential, "passphrase", "Example")).rejects.toBe(
        error,
      );
    });

    it.each([
      ["the server cannot be reached", new PassboltServiceUnavailableError("Unable to reach the server.")],
      ["a later step fails", new Error("Could not cache the resource.")],
    ])("should tell the passkey may be saved when %s", async (_, error) => {
      expect.assertions(2);
      jest.spyOn(console, "error").mockImplementation(() => {});
      ResourceCreateService.prototype.create.mockRejectedValue(error);
      const promise = createService().create(preparedCreateRequest(), credential, "passphrase", "Example");
      await expect(promise).rejects.toThrow(PasskeyNotRegisteredError);
      await expect(promise).rejects.toThrow("The passkey may be saved in passbolt");
    });
  });
});
