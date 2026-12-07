/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2023 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2023 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         4.3.0
 */

import DecryptAndParseResourceSecretService from "./decryptAndParseResourceSecretService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import EncryptMessageService from "../crypto/encryptMessageService";
import PlaintextEntity from "../../model/entity/plaintext/plaintextEntity";
import SecretEntity from "passbolt-styleguide/src/shared/models/entity/secret/secretEntity";
import ResourceTypeEntity from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity";
import {
  resourceTypePasswordAndDescriptionDto,
  resourceTypePasswordDescriptionTotpDto,
  resourceTypePasswordStringDto,
  resourceTypeTotpDto,
  resourceTypeV5CustomFieldsDto,
  resourceTypeV5DefaultDto,
  resourceTypeV5DefaultTotpDto,
  resourceTypeV5PasskeyDto,
  resourceTypeV5PasswordStringDto,
  resourceTypeV5StandaloneNoteDto,
  resourceTypeV5StandalonePinCodeDto,
  resourceTypeV5TotpDto,
} from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity.test.data";
import { defaultSecretDataV4DefaultData } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV4DefaultEntity.test.data";
import { defaultSecretDataV4DefaultTotpEntityDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV4DefaultTotpEntity.test.data";
import { defaultSecretDataV4StandaloneTotpDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV4StandaloneTotpEntity.test.data";
import { defaultSecretDataV5DefaultDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5DefaultEntity.test.data";
import { defaultSecretDataV5DefaultTotpEntityDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5DefaultTotpEntity.test.data";
import { defaultSecretDataV5StandaloneTotpDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5StandaloneTotpEntity.test.data";
import { defaultSecretDataV5StandaloneCustomFieldsCollectionDtos } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5StandaloneCustomFieldsCollection.test.data";
import { defaultSecretDataV5StandaloneNoteDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5StandaloneNoteEntity.test.data";
import { defaultSecretDataV5StandalonePinCodeDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5StandalonePinCodeEntity.test.data";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";

// One secret per resource type, as each type writes it: string types raw, JSON types as JSON.
const SECRETS_BY_RESOURCE_TYPE = [
  { resourceTypeDto: resourceTypePasswordStringDto, secret: "this-is-a-secret-password" },
  { resourceTypeDto: resourceTypePasswordAndDescriptionDto, secret: JSON.stringify(defaultSecretDataV4DefaultData()) },
  {
    resourceTypeDto: resourceTypePasswordDescriptionTotpDto,
    secret: JSON.stringify(defaultSecretDataV4DefaultTotpEntityDto()),
  },
  { resourceTypeDto: resourceTypeTotpDto, secret: JSON.stringify(defaultSecretDataV4StandaloneTotpDto()) },
  { resourceTypeDto: resourceTypeV5DefaultDto, secret: JSON.stringify(defaultSecretDataV5DefaultDto()) },
  { resourceTypeDto: resourceTypeV5PasswordStringDto, secret: "this-is-a-secret-password" },
  { resourceTypeDto: resourceTypeV5DefaultTotpDto, secret: JSON.stringify(defaultSecretDataV5DefaultTotpEntityDto()) },
  { resourceTypeDto: resourceTypeV5TotpDto, secret: JSON.stringify(defaultSecretDataV5StandaloneTotpDto()) },
  {
    resourceTypeDto: resourceTypeV5CustomFieldsDto,
    secret: JSON.stringify(defaultSecretDataV5StandaloneCustomFieldsCollectionDtos()),
  },
  { resourceTypeDto: resourceTypeV5StandaloneNoteDto, secret: JSON.stringify(defaultSecretDataV5StandaloneNoteDto()) },
  {
    resourceTypeDto: resourceTypeV5StandalonePinCodeDto,
    secret: JSON.stringify(defaultSecretDataV5StandalonePinCodeDto()),
  },
  { resourceTypeDto: resourceTypeV5PasskeyDto, secret: JSON.stringify(defaultSecretDataV5PasskeyDto()) },
].map(({ resourceTypeDto, secret }) => ({ slug: resourceTypeDto().slug, resourceTypeDto, secret }));
const STRING_RESOURCE_TYPES = [resourceTypePasswordStringDto, resourceTypeV5PasswordStringDto].map(
  (resourceTypeDto) => ({
    slug: resourceTypeDto().slug,
    resourceTypeDto,
  }),
);
// The v5 JSON secrets, which carry object_type.
const V5_JSON_SECRETS = SECRETS_BY_RESOURCE_TYPE.filter(
  ({ slug }) => slug.startsWith("v5-") && slug !== "v5-password-string",
).map(({ slug, secret }) => ({ secretSlug: slug, secret }));
const STRING_SECRETS_THAT_PARSE_AS_JSON = [
  {
    scenario: "a service account file",
    secret: JSON.stringify({ type: "service_account", private_key: "-----BEGIN PRIVATE KEY-----" }),
  },
  { scenario: "a number", secret: "123456" },
  { scenario: "null", secret: "null" },
];

describe("DecryptAndParseResourceSecretService", () => {
  describe("decryptAndParse", () => {
    it("should decrypt and parse valid resource secret.", async () => {
      expect.assertions(2);
      const publicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.betty.public);
      const privateKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.betty.private_decrypted);
      const plaintextSecretDto = { password: "password-test", description: "description-test" };
      const plaintextSecretMessage = JSON.stringify(plaintextSecretDto);
      const encryptedSecretMessage = await EncryptMessageService.encrypt(plaintextSecretMessage, publicKey);
      const secret = new SecretEntity({ data: encryptedSecretMessage });
      const resourceType = new ResourceTypeEntity(resourceTypePasswordAndDescriptionDto());
      const plaintextSecret = await DecryptAndParseResourceSecretService.decryptAndParse(
        secret,
        resourceType,
        privateKey,
      );
      expect(plaintextSecret).toBeInstanceOf(PlaintextEntity);
      expect(plaintextSecret.toDto()).toEqual(plaintextSecretDto);
    });

    it("should not accept secret without valid data message.", async () => {
      expect.assertions(1);
      const privateKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.betty.private_decrypted);
      const data = "-----BEGIN PGP MESSAGE-----\n" + " invalid-secret-message\n" + "-----END PGP MESSAGE-----";
      const secret = new SecretEntity({ data });
      const resourceType = new ResourceTypeEntity(resourceTypePasswordAndDescriptionDto());
      const resultPromise = DecryptAndParseResourceSecretService.decryptAndParse(secret, resourceType, privateKey);
      await expect(resultPromise).rejects.toThrow("The message should be a valid openpgp message.");
    });
  });

  describe("parse", () => {
    it.each(SECRETS_BY_RESOURCE_TYPE.filter((data) => data.slug !== "v5-passkey"))(
      "should parse a $slug secret under its own resource type",
      async (data) => {
        expect.assertions(1);
        const resourceType = new ResourceTypeEntity(data.resourceTypeDto());
        const promise = DecryptAndParseResourceSecretService.parse(data.secret, resourceType);
        await expect(promise).resolves.toBeInstanceOf(PlaintextEntity);
      },
    );

    it("should refuse a passkey secret under the v5-passkey resource type", async () => {
      expect.assertions(1);
      const resourceType = new ResourceTypeEntity(resourceTypeV5PasskeyDto());
      const promise = DecryptAndParseResourceSecretService.parse(
        JSON.stringify(defaultSecretDataV5PasskeyDto()),
        resourceType,
      );
      await expect(promise).rejects.toThrow("The secret of this resource type cannot be disclosed.");
    });

    it.each(SECRETS_BY_RESOURCE_TYPE.filter((data) => data.slug !== "v5-passkey"))(
      "should refuse a passkey secret under the $slug resource type",
      async (data) => {
        expect.assertions(1);
        const resourceType = new ResourceTypeEntity(data.resourceTypeDto());
        const promise = DecryptAndParseResourceSecretService.parse(
          JSON.stringify(defaultSecretDataV5PasskeyDto()),
          resourceType,
        );
        await expect(promise).rejects.toThrow("The secret does not match its resource type.");
      },
    );

    it.each(STRING_RESOURCE_TYPES.flatMap((type) => V5_JSON_SECRETS.map((secret) => ({ ...type, ...secret }))))(
      "should refuse a $secretSlug secret under the $slug resource type",
      async (data) => {
        expect.assertions(1);
        const resourceType = new ResourceTypeEntity(data.resourceTypeDto());
        const promise = DecryptAndParseResourceSecretService.parse(data.secret, resourceType);
        await expect(promise).rejects.toThrow("The secret does not match its resource type.");
      },
    );

    it.each(
      STRING_RESOURCE_TYPES.flatMap((type) =>
        STRING_SECRETS_THAT_PARSE_AS_JSON.map((secret) => ({ ...type, ...secret })),
      ),
    )("should keep a string secret holding $scenario under the $slug resource type", async (data) => {
      expect.assertions(1);
      const resourceType = new ResourceTypeEntity(data.resourceTypeDto());
      const plaintextSecret = await DecryptAndParseResourceSecretService.parse(data.secret, resourceType);
      expect(plaintextSecret.password).toStrictEqual(data.secret);
    });

    it("should parse a resource without encrypted description plaintext secret.", async () => {
      expect.assertions(2);
      const secretMessage = "password";
      const resourceType = new ResourceTypeEntity(resourceTypePasswordStringDto());
      const plaintextSecret = await DecryptAndParseResourceSecretService.parse(secretMessage, resourceType);
      expect(plaintextSecret).toBeInstanceOf(PlaintextEntity);
      expect(plaintextSecret.password).toEqual(secretMessage);
    });

    it("should parse a resource with encrypted description plaintext secret.", async () => {
      expect.assertions(3);
      const secretMessage = '{"password":"password-test","description":"description-test"}';
      const resourceType = new ResourceTypeEntity(resourceTypePasswordAndDescriptionDto());
      const plaintextSecret = await DecryptAndParseResourceSecretService.parse(secretMessage, resourceType);
      expect(plaintextSecret).toBeInstanceOf(PlaintextEntity);
      expect(plaintextSecret.password).toEqual("password-test");
      expect(plaintextSecret.description).toEqual("description-test");
    });

    it("should not parse a resource with encrypted description plaintext secret with an invalid json secret.", async () => {
      expect.assertions(1);
      const secretMessage = "invalid-json";
      const resourceType = new ResourceTypeEntity(resourceTypePasswordAndDescriptionDto());
      const resultPromise = DecryptAndParseResourceSecretService.parse(secretMessage, resourceType);
      await expect(resultPromise).rejects.toThrow("Unable to parse the secret.");
    });
  });
});
