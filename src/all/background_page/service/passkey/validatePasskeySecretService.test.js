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
import ValidatePasskeySecretService from "./validatePasskeySecretService";
import PasskeyPrfService from "./passkeyPrfService";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import { defaultPasskeySecretDto } from "./validatePasskeySecretService.test.data";

describe("ValidatePasskeySecretService", () => {
  describe("ValidatePasskeySecretService::validate", () => {
    it("should return the credential id, the user handle and the keys, not extractable", async () => {
      expect.assertions(6);
      const secret = defaultPasskeySecretDto();

      const result = await ValidatePasskeySecretService.validate(secret, "example.com", "example.com");

      expect(result.credentialId).toStrictEqual(Base64UrlConvert.fromBase64Url(secret.credential_id));
      expect(result.userHandle).toStrictEqual(Base64UrlConvert.fromBase64Url(secret.user_handle));
      expect(result.privateKey.extractable).toStrictEqual(false);
      expect(result.privateKey.algorithm).toStrictEqual({ name: "ECDSA", namedCurve: "P-256" });
      expect(result.prfKey.extractable).toStrictEqual(false);
      // The prf key is cred_with_uv: same output as the imported secret.
      const expectedPrfKey = await PasskeyPrfService.importSecret(
        Base64UrlConvert.fromBase64Url(secret.hmac_credentials.cred_with_uv),
      );
      const prf = { eval: { first: { $bytes: "AQ" } } };
      expect(await PasskeyPrfService.evaluateOnCreate(prf, result.prfKey)).toStrictEqual(
        await PasskeyPrfService.evaluateOnCreate(prf, expectedPrfKey),
      );
    });

    it("should return no prf key for a passkey without hmac credentials", async () => {
      expect.assertions(1);
      const secret = defaultPasskeySecretDto({ hmac_credentials: undefined });
      const result = await ValidatePasskeySecretService.validate(secret, "example.com", "example.com");
      expect(result.prfKey).toBeNull();
    });

    it.each([
      ["the metadata belongs to another relying party", "other.com", "example.com"],
      ["the request comes from another relying party", "example.com", "other.com"],
    ])("should refuse a secret when %s", async (_, metadataRpId, requestRpId) => {
      expect.assertions(1);
      const promise = ValidatePasskeySecretService.validate(defaultPasskeySecretDto(), metadataRpId, requestRpId);
      await expect(promise).rejects.toThrow("The passkey secret is not bound to this relying party.");
    });

    it("should refuse hmac credentials of another algorithm", async () => {
      expect.assertions(1);
      const secret = defaultPasskeySecretDto({
        hmac_credentials: { ...defaultPasskeySecretDto().hmac_credentials, algorithm: "hmac-sha512" },
      });
      const promise = ValidatePasskeySecretService.validate(secret, "example.com", "example.com");
      await expect(promise).rejects.toThrow(PasskeyCredentialUnavailableError);
    });

    it("should refuse a private key that is not a P-256 key", async () => {
      expect.assertions(1);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, true, ["sign"]);
      const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey));
      const secret = defaultPasskeySecretDto({ private_key: Base64UrlConvert.toBase64Url(pkcs8) });
      const promise = ValidatePasskeySecretService.validate(secret, "example.com", "example.com");
      await expect(promise).rejects.toThrow("The passkey key material cannot be used.");
    });

    it.each([
      ["a private key that is not PKCS#8", { private_key: "AQID" }],
      ["a credential id that is not base64url", { credential_id: "yuDS1TCepE+VXzAgRc2VJw" }],
      ["a user handle that is not base64url", { user_handle: "a" }],
      ["a prf secret that is not base64url", { hmac_credentials: { algorithm: "hmac-sha256", cred_with_uv: "=" } }],
    ])("should refuse %s", async (_, data) => {
      expect.assertions(1);
      const promise = ValidatePasskeySecretService.validate(
        defaultPasskeySecretDto(data),
        "example.com",
        "example.com",
      );
      await expect(promise).rejects.toThrow(PasskeyCredentialUnavailableError);
    });
  });
});
