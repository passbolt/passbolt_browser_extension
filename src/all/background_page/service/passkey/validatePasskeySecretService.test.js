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
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import ResourceMetadataEntity from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";
import { defaultPasskeySecretDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeySecretEntity.test.data";
import { defaultPasskeyMetadataDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyMetadataEntity.test.data";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";

/**
 * The metadata of the passkey of the default secret.
 * @param {object} [data] The properties to override.
 * @returns {ResourceMetadataEntity}
 */
const passkeyMetadata = (data = {}) => new ResourceMetadataEntity({ ...resourcePasskeyDto().metadata, ...data });

/**
 * The default secret with passkey properties overridden.
 * @param {object} passkeyData The passkey properties to override.
 * @returns {SecretDataV5PasskeyEntity}
 */
const passkeySecret = (passkeyData) =>
  new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ passkey: defaultPasskeySecretDto(passkeyData) }));

describe("ValidatePasskeySecretService", () => {
  describe("ValidatePasskeySecretService::validate", () => {
    it("should return the credential id, the user handle and the keys, not extractable", async () => {
      expect.assertions(6);
      const secretDto = defaultSecretDataV5PasskeyDto();

      const result = await ValidatePasskeySecretService.validate(
        new SecretDataV5PasskeyEntity(secretDto),
        passkeyMetadata(),
        "example.com",
      );

      expect(result.credentialId).toStrictEqual(Base64UrlConvert.fromBase64Url(secretDto.passkey.credential_id));
      expect(result.userHandle).toStrictEqual(Base64UrlConvert.fromBase64Url(defaultPasskeyMetadataDto().user_handle));
      expect(result.privateKey.extractable).toStrictEqual(false);
      expect(result.privateKey.algorithm).toStrictEqual({ name: "ECDSA", namedCurve: "P-256" });
      expect(result.prfKey.extractable).toStrictEqual(false);
      // The prf key is cred_with_uv: same output as the imported secret.
      const expectedPrfKey = await EvaluatePasskeyPrfService.importSecret(
        Base64UrlConvert.fromBase64Url(secretDto.passkey.hmac_credentials.cred_with_uv),
      );
      const prf = { eval: { first: { $bytes: "AQ" } } };
      expect(await EvaluatePasskeyPrfService.evaluateOnCreate(prf, result.prfKey)).toStrictEqual(
        await EvaluatePasskeyPrfService.evaluateOnCreate(prf, expectedPrfKey),
      );
    });

    it("should return no prf key for a passkey without hmac credentials", async () => {
      expect.assertions(1);
      const secret = passkeySecret({ hmac_credentials: undefined });

      const result = await ValidatePasskeySecretService.validate(secret, passkeyMetadata(), "example.com");

      expect(result.prfKey).toBeNull();
    });

    it.each([
      [
        "the metadata belongs to another relying party",
        { passkey: defaultPasskeyMetadataDto({ rp_id: "other.com" }) },
        "example.com",
      ],
      ["the request comes from another relying party", {}, "other.com"],
      [
        "the metadata belongs to another passkey",
        { passkey: defaultPasskeyMetadataDto({ credential_id: "AQIDBAUGBwgJCgsMDQ4PEA" }) },
        "example.com",
      ],
      ["the metadata shows another username", { username: "betty@example.com" }, "example.com"],
    ])("should refuse a secret when %s", async (_, metadataData, requestRpId) => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata(metadataData), requestRpId);
      await expect(promise).rejects.toThrow("The passkey secret is not bound to the metadata and the request.");
    });

    it("should accept a secret whatever the metadata uris", async () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      const metadata = passkeyMetadata({ uris: ["https://other.com/login"] });
      await expect(ValidatePasskeySecretService.validate(secret, metadata, "example.com")).resolves.toBeDefined();
    });

    it("should accept an empty username in the secret and the metadata", async () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ username: "" }));
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata({ username: "" }), "example.com");
      await expect(promise).resolves.toBeDefined();
    });

    it("should refuse an empty secret username when the metadata shows one", async () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ username: "" }));
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata(), "example.com");
      await expect(promise).rejects.toThrow("The passkey secret is not bound to the metadata and the request.");
    });

    it("should refuse a secret when the metadata has no passkey", async () => {
      expect.assertions(1);
      const metadataDto = resourcePasskeyDto().metadata;
      delete metadataDto.passkey;
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      const promise = ValidatePasskeySecretService.validate(
        secret,
        new ResourceMetadataEntity(metadataDto),
        "example.com",
      );
      await expect(promise).rejects.toThrow("The passkey secret is not bound to the metadata and the request.");
    });

    it("should refuse a private key that is not a P-256 key", async () => {
      expect.assertions(1);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, true, ["sign"]);
      const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey));
      const secret = passkeySecret({ private_key: Base64UrlConvert.toBase64Url(pkcs8) });
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata(), "example.com");
      await expect(promise).rejects.toThrow("The passkey key material cannot be used.");
    });

    it("should refuse a private key that is not PKCS#8", async () => {
      expect.assertions(1);
      const secret = passkeySecret({ private_key: "A".repeat(120) });
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata(), "example.com");
      await expect(promise).rejects.toThrow("The passkey key material cannot be used.");
    });

    it("should refuse a secret that is not a passkey secret entity", async () => {
      expect.assertions(1);
      const promise = ValidatePasskeySecretService.validate(
        defaultSecretDataV5PasskeyDto(),
        passkeyMetadata(),
        "example.com",
      );
      await expect(promise).rejects.toThrow(TypeError);
    });

    it("should refuse metadata that is not a resource metadata entity", async () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      const promise = ValidatePasskeySecretService.validate(secret, passkeyMetadata().toDto(), "example.com");
      await expect(promise).rejects.toThrow(TypeError);
    });
  });
});
