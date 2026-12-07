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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import ResourceMetadataEntity from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";
import { defaultPasskeyMetadataDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyMetadataEntity.test.data";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";

/**
 * The metadata of the passkey of the default secret.
 * @param {object} [data] The properties to override.
 * @returns {ResourceMetadataEntity}
 */
const passkeyMetadata = (data = {}) => new ResourceMetadataEntity({ ...resourcePasskeyDto().metadata, ...data });

describe("ValidatePasskeySecretService", () => {
  describe("ValidatePasskeySecretService::validate", () => {
    it("should return the credential id and the user handle", () => {
      expect.assertions(1);
      const secretDto = defaultSecretDataV5PasskeyDto();

      const result = ValidatePasskeySecretService.validate(
        new SecretDataV5PasskeyEntity(secretDto),
        passkeyMetadata(),
        "example.com",
      );

      expect(result).toStrictEqual({
        credentialId: Base64UrlConvert.fromBase64Url(secretDto.passkey.credential_id),
        userHandle: Base64UrlConvert.fromBase64Url(defaultPasskeyMetadataDto().user_handle),
      });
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
    ])("should refuse a secret when %s", (_, metadataData, requestRpId) => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      expect(() => ValidatePasskeySecretService.validate(secret, passkeyMetadata(metadataData), requestRpId)).toThrow(
        "The passkey secret is not bound to the metadata and the request.",
      );
    });

    it("should accept a secret whatever the metadata uris", () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      const metadata = passkeyMetadata({ uris: ["https://other.com/login"] });
      expect(() => ValidatePasskeySecretService.validate(secret, metadata, "example.com")).not.toThrow();
    });

    it("should accept an empty username in the secret and the metadata", () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ username: "" }));
      expect(() =>
        ValidatePasskeySecretService.validate(secret, passkeyMetadata({ username: "" }), "example.com"),
      ).not.toThrow();
    });

    it("should refuse an empty secret username when the metadata shows one", () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ username: "" }));
      expect(() => ValidatePasskeySecretService.validate(secret, passkeyMetadata(), "example.com")).toThrow(
        "The passkey secret is not bound to the metadata and the request.",
      );
    });

    it("should refuse a secret when the metadata has no passkey", () => {
      expect.assertions(1);
      const metadataDto = resourcePasskeyDto().metadata;
      delete metadataDto.passkey;
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      expect(() =>
        ValidatePasskeySecretService.validate(secret, new ResourceMetadataEntity(metadataDto), "example.com"),
      ).toThrow("The passkey secret is not bound to the metadata and the request.");
    });

    it("should refuse a secret that is not a passkey secret entity", () => {
      expect.assertions(1);
      expect(() =>
        ValidatePasskeySecretService.validate(defaultSecretDataV5PasskeyDto(), passkeyMetadata(), "example.com"),
      ).toThrow(TypeError);
    });

    it("should refuse metadata that is not a resource metadata entity", () => {
      expect.assertions(1);
      const secret = new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto());
      expect(() => ValidatePasskeySecretService.validate(secret, passkeyMetadata().toDto(), "example.com")).toThrow(
        TypeError,
      );
    });
  });
});
