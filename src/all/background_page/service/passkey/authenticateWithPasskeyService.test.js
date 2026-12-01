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
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import { defaultResourceMetadataDto } from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity.test.data";
import { TEST_RESOURCE_TYPE_V5_PASSKEY } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity.test.data";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";
import { defaultPasskeySecretDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeySecretEntity.test.data";
import { defaultPasskeyMetadataDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyMetadataEntity.test.data";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import DecryptPasskeySecretService from "./decryptPasskeySecretService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import GetPassphraseService from "../passphrase/getPassphraseService";
import PasskeyVerificationModeService from "./passkeyVerificationModeService";
import PassphraseStorageService from "../session_storage/passphraseStorageService";
import AuthenticateWithPasskeyService from "./authenticateWithPasskeyService";

describe("AuthenticateWithPasskeyService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const clientDataJson = new TextEncoder().encode('{"type":"webauthn.get"}');
  let worker, passkey;

  /**
   * A passkey resource of example.com with the given metadata.
   * @param {object} metadataData Metadata fields to override.
   * @returns {object}
   */
  const passkeyDto = (metadataData = {}) =>
    resourcePasskeyDto({
      metadata: defaultResourceMetadataDto({
        resource_type_id: TEST_RESOURCE_TYPE_V5_PASSKEY,
        name: "Example passkey",
        username: "ada@example.com",
        uris: ["https://example.com"],
        passkey: defaultPasskeyMetadataDto(),
        ...metadataData,
      }),
    });

  /**
   * Make a get request wait for the user with the passkey they can pick.
   * @param {object} options Request options to override.
   * @param {object} passkeyResourceDto The passkey the user can pick.
   * @param {string} rpId The rp id of the request.
   */
  const mockPendingRequest = (options = {}, passkeyResourceDto = passkeyDto(), rpId = "example.com") => {
    passkey = passkeyResourceDto;
    jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({
      requestType: "get",
      preparedRequest: {
        options: new PasskeyCredentialRequestOptionsEntity(
          defaultPasskeyCredentialRequestOptionsDto({
            rpId,
            allowCredentials: [],
            userVerification: "preferred",
            ...options,
          }),
        ),
        rpId,
        clientDataJson,
      },
      passkeys: new ResourcesCollection([passkeyResourceDto]),
    });
  };

  /**
   * Make the passkey secret decrypt to the given secret.
   * @param {object} passkeyData Secret passkey fields to override.
   */
  const mockSecret = (passkeyData = {}) => {
    const secretDto = defaultSecretDataV5PasskeyDto({ passkey: defaultPasskeySecretDto(passkeyData) });
    jest
      .spyOn(DecryptPasskeySecretService.prototype, "findAndDecrypt")
      .mockResolvedValue(new SecretDataV5PasskeyEntity(secretDto));
  };

  /**
   * Sign in for the QuickAccess worker.
   * @param {string} resourceId The id of the passkey the user picked.
   * @returns {Promise<void>}
   */
  const authenticate = (resourceId) =>
    new AuthenticateWithPasskeyService(account, apiClientOptions).authenticate(worker, pendingRequestId, resourceId);

  /**
   * The answer the site got.
   * @returns {object}
   */
  const settledAnswer = () => PendingPasskeyRequestService.settle.mock.calls[0][1];

  beforeEach(() => {
    jest.restoreAllMocks();
    worker = { port: { emit: jest.fn() } };
    jest.spyOn(PendingPasskeyRequestService, "settle").mockImplementation(() => {});
    jest.spyOn(PassphraseStorageService, "get").mockResolvedValue("stored passphrase");
    jest.spyOn(GetPassphraseService.prototype, "requestPassphrase").mockResolvedValue("entered passphrase");
    jest.spyOn(PasskeyVerificationModeService.prototype, "getPromptPurpose").mockResolvedValue("verify-organisation");
    jest.spyOn(PasskeyAuthenticatorService, "getAssertion");
    mockSecret();
  });

  describe("::authenticate", () => {
    it("should sign in with the picked passkey and answer the site with the assertion", async () => {
      expect.assertions(5);
      mockPendingRequest();
      await authenticate(passkey.id);
      expect(DecryptPasskeySecretService.prototype.findAndDecrypt).toHaveBeenCalledWith(
        passkey.id,
        "stored passphrase",
      );
      expect(PasskeyAuthenticatorService.getAssertion).toHaveBeenCalledWith({
        rpId: "example.com",
        clientDataJson,
        userVerified: false,
        privateKey: expect.any(CryptoKey),
      });
      const answer = settledAnswer();
      expect(answer).toMatchObject({
        success: true,
        result: {
          action: "answer",
          credential: {
            id: "yuDS1TCepE-VXzAgRc2VJw",
            type: "public-key",
            response: { userHandle: "tgxcV0RS0EwaVt_lsRJB63GS0tUJcLPeJz5o2rlkG8M" },
            clientExtensionResults: {},
          },
        },
      });
      expect(answer.result.credential.response.signature).toBeTruthy();
      expect(answer.result.credential.response.authenticatorData).toBeTruthy();
    });

    it("should verify the user when the site requires it, with the passphrase entered in QuickAccess", async () => {
      expect.assertions(2);
      mockPendingRequest({ userVerification: "required" });
      await authenticate(passkey.id);
      expect(GetPassphraseService.prototype.requestPassphrase).toHaveBeenCalledWith(worker, {
        passkeyPrompt: { rpId: "example.com", purpose: "verify-organisation", ceremony: "get" },
      });
      expect(PasskeyAuthenticatorService.getAssertion.mock.calls[0][0].userVerified).toStrictEqual(true);
    });

    it("should answer the same prf output on every sign-in", async () => {
      expect.assertions(2);
      mockPendingRequest({ extensions: { prf: { eval: { first: { $bytes: "AQ" } } } } });
      await authenticate(passkey.id);
      await authenticate(passkey.id);
      const [first, second] = PendingPasskeyRequestService.settle.mock.calls.map(
        ([, answer]) => answer.result.credential.clientExtensionResults.prf.results.first,
      );
      expect(first).toHaveLength(43);
      expect(second).toStrictEqual(first);
    });

    it.each([
      [
        "the metadata of another relying party",
        () =>
          mockPendingRequest(
            {},
            passkeyDto({ passkey: defaultPasskeyMetadataDto({ rp_id: "other.example.com" }) }),
            "other.example.com",
          ),
        () => {},
      ],
      [
        "a secret of another passkey",
        () => mockPendingRequest(),
        () => mockSecret({ credential_id: "AAECAwQFBgcICQoLDA0ODw" }),
      ],
      [
        "a secret its decryption refuses",
        () => mockPendingRequest(),
        () =>
          DecryptPasskeySecretService.prototype.findAndDecrypt.mockRejectedValue(
            new PasskeyCredentialUnavailableError(),
          ),
      ],
    ])(
      "should keep the request waiting, without signing, for a passkey with %s",
      async (_, mockRequest, mockDecrypted) => {
        expect.assertions(3);
        mockRequest();
        mockDecrypted();
        await expect(authenticate(passkey.id)).rejects.toThrow(PasskeyCredentialUnavailableError);
        expect(PasskeyAuthenticatorService.getAssertion).not.toHaveBeenCalled();
        expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
      },
    );

    it("should keep the request waiting when the assertion cannot be built", async () => {
      expect.assertions(2);
      mockPendingRequest();
      const error = new Error("The assertion could not be signed.");
      PasskeyAuthenticatorService.getAssertion.mockRejectedValue(error);
      await expect(authenticate(passkey.id)).rejects.toBe(error);
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should sign in on a later pick after a failed one", async () => {
      expect.assertions(3);
      mockPendingRequest();
      DecryptPasskeySecretService.prototype.findAndDecrypt.mockRejectedValueOnce(new Error("Network error."));
      await expect(authenticate(passkey.id)).rejects.toThrow("Network error.");
      await authenticate(passkey.id);
      expect(PendingPasskeyRequestService.settle).toHaveBeenCalledTimes(1);
      expect(settledAnswer()).toMatchObject({ success: true, result: { action: "answer" } });
    });

    it("should leave the request waiting for another choice, without decrypting, when the user cancels the passphrase", async () => {
      expect.assertions(3);
      mockPendingRequest({ userVerification: "required" });
      const error = { name: "UserAbortsOperationError", message: "The dialog has been closed." };
      GetPassphraseService.prototype.requestPassphrase.mockRejectedValue(error);
      await expect(authenticate(passkey.id)).rejects.toBe(error);
      expect(DecryptPasskeySecretService.prototype.findAndDecrypt).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should refuse a passkey the request did not offer, without answering the site", async () => {
      expect.assertions(3);
      mockPendingRequest();
      await expect(authenticate(passkeyDto().id)).rejects.toThrow("The passkey is not one the request offered.");
      expect(DecryptPasskeySecretService.prototype.findAndDecrypt).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });

    it("should sign nothing when the page ends the request while the user enters the passphrase", async () => {
      expect.assertions(2);
      mockPendingRequest({ userVerification: "required" });
      GetPassphraseService.prototype.requestPassphrase.mockImplementation(async () => {
        PendingPasskeyRequestService.get.mockImplementation(() => {
          throw new Error("The passkey request is no longer pending.");
        });
        return "passphrase";
      });
      await expect(authenticate(passkey.id)).rejects.toThrow("The passkey request is no longer pending.");
      expect(DecryptPasskeySecretService.prototype.findAndDecrypt).not.toHaveBeenCalled();
    });

    it("should do nothing when the request is no longer pending", async () => {
      expect.assertions(2);
      await expect(authenticate(passkeyDto().id)).rejects.toThrow("The passkey request is no longer pending.");
      expect(PendingPasskeyRequestService.settle).not.toHaveBeenCalled();
    });
  });
});
