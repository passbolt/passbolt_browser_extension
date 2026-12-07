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
import SecretEntity from "passbolt-styleguide/src/shared/models/entity/secret/secretEntity";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";
import { defaultPasskeySecretDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeySecretEntity.test.data";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import GetDecryptedUserPrivateKeyService from "../account/getDecryptedUserPrivateKeyService";
import EncryptMessageService from "../crypto/encryptMessageService";
import FindSecretService from "../secret/findSecretService";
import DecryptPasskeySecretService from "./decryptPasskeySecretService";

describe("DecryptPasskeySecretService", () => {
  const resourceId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";
  const service = new DecryptPasskeySecretService(
    new AccountEntity(defaultAccountDto()),
    new ApiClientOptions().setBaseUrl("https://localhost"),
  );

  /**
   * Make the API return the given plaintext, encrypted for the user.
   * @param {string} plaintext The secret plaintext.
   * @returns {Promise<void>}
   */
  const mockSecret = async (plaintext) => {
    const publicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.ada.public);
    const data = await EncryptMessageService.encrypt(plaintext, publicKey);
    jest.spyOn(FindSecretService.prototype, "findByResourceId").mockResolvedValue(new SecretEntity({ data }));
  };

  beforeEach(async () => {
    jest.restoreAllMocks();
    const privateKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.ada.private_decrypted);
    jest.spyOn(GetDecryptedUserPrivateKeyService, "getKey").mockResolvedValue(privateKey);
  });

  describe("::findAndDecrypt", () => {
    it("should find the secret of the resource and decrypt it with the user key", async () => {
      expect.assertions(4);
      const secretDto = defaultSecretDataV5PasskeyDto();
      await mockSecret(JSON.stringify(secretDto));
      const secret = await service.findAndDecrypt(resourceId, "passphrase");
      expect(FindSecretService.prototype.findByResourceId).toHaveBeenCalledWith(resourceId);
      expect(GetDecryptedUserPrivateKeyService.getKey).toHaveBeenCalledWith("passphrase");
      expect(secret).toBeInstanceOf(SecretDataV5PasskeyEntity);
      expect(secret.toDto()).toStrictEqual(secretDto);
    });

    it("should drop a key another client added to the secret", async () => {
      expect.assertions(1);
      const secretDto = defaultSecretDataV5PasskeyDto();
      await mockSecret(JSON.stringify({ ...secretDto, password: "added by another client" }));
      const secret = await service.findAndDecrypt(resourceId, "passphrase");
      expect(secret.toDto()).toStrictEqual(secretDto);
    });

    it.each([
      ["a secret that is not JSON", "not json"],
      ["a password secret", JSON.stringify({ object_type: "PASSBOLT_SECRET_DATA", password: "secret" })],
      [
        "a secret without the passkey marker",
        JSON.stringify(defaultSecretDataV5PasskeyDto({ object_type: undefined })),
      ],
      [
        "a secret with a malformed key",
        JSON.stringify(
          defaultSecretDataV5PasskeyDto({ passkey: defaultPasskeySecretDto({ private_key: "not base64url!" }) }),
        ),
      ],
      [
        "a secret of an unknown algorithm",
        JSON.stringify(defaultSecretDataV5PasskeyDto({ passkey: defaultPasskeySecretDto({ algorithm: -257 }) })),
      ],
    ])("should refuse %s as an unavailable passkey", async (_, plaintext) => {
      expect.assertions(1);
      await mockSecret(plaintext);
      await expect(service.findAndDecrypt(resourceId, "passphrase")).rejects.toThrow(PasskeyCredentialUnavailableError);
    });
  });
});
