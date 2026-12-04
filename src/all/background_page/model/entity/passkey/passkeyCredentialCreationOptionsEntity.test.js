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
import EntitySchema from "passbolt-styleguide/src/shared/models/entity/abstract/entitySchema";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import * as assertEntityProperty from "passbolt-styleguide/test/assert/assertEntityProperty";
import PasskeyCredentialCreationOptionsEntity from "./passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "./passkeyCredentialCreationOptionsEntity.test.data";

const SUCCESS_OBJECT_SCENARIOS = [assertEntityProperty.SCENARIO_OBJECT];
const FAIL_OBJECT_SCENARIOS = [
  assertEntityProperty.SCENARIO_STRING,
  assertEntityProperty.SCENARIO_INTEGER,
  assertEntityProperty.SCENARIO_TRUE,
];

describe("PasskeyCredentialCreationOptionsEntity", () => {
  describe("PasskeyCredentialCreationOptionsEntity::getSchema", () => {
    it("schema must validate", () => {
      EntitySchema.validateSchema(
        PasskeyCredentialCreationOptionsEntity.name,
        PasskeyCredentialCreationOptionsEntity.getSchema(),
      );
    });

    it("validates rp property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialCreationOptionsEntity,
        "rp",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.required(PasskeyCredentialCreationOptionsEntity, "rp");
    });

    it("validates user property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialCreationOptionsEntity,
        "user",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.required(PasskeyCredentialCreationOptionsEntity, "user");
    });

    it("validates challenge property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialCreationOptionsEntity,
        "challenge",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.required(PasskeyCredentialCreationOptionsEntity, "challenge");
    });

    it("validates pubKeyCredParams property", () => {
      assertEntityProperty.array(PasskeyCredentialCreationOptionsEntity, "pubKeyCredParams");
      assertEntityProperty.required(PasskeyCredentialCreationOptionsEntity, "pubKeyCredParams");
    });

    it("validates excludeCredentials property", () => {
      assertEntityProperty.array(PasskeyCredentialCreationOptionsEntity, "excludeCredentials");
      assertEntityProperty.notRequired(PasskeyCredentialCreationOptionsEntity, "excludeCredentials");
    });

    it("validates authenticatorSelection property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialCreationOptionsEntity,
        "authenticatorSelection",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.notRequired(PasskeyCredentialCreationOptionsEntity, "authenticatorSelection");
    });

    it("validates extensions property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialCreationOptionsEntity,
        "extensions",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.notRequired(PasskeyCredentialCreationOptionsEntity, "extensions");
    });
  });

  describe("PasskeyCredentialCreationOptionsEntity::constructor", () => {
    it("works with valid options", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto();
      const entity = new PasskeyCredentialCreationOptionsEntity(dto);
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it("works with the minimal options", () => {
      expect.assertions(1);
      const dto = {
        rp: { name: "Example" },
        user: { id: { $bytes: "AQ" }, name: "", displayName: "" },
        challenge: { $bytes: "" },
        pubKeyCredParams: [],
      };
      const entity = new PasskeyCredentialCreationOptionsEntity(dto);
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it("drops the unknown properties at every level", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto();
      const entity = new PasskeyCredentialCreationOptionsEntity({
        ...dto,
        rp: { ...dto.rp, icon: "https://example.com/icon.png" },
        user: { ...dto.user, id: { ...dto.user.id, other: 1 } },
        timeout: 60000,
        excludeCredentials: [{ ...dto.excludeCredentials[0], transports: ["internal"] }],
        authenticatorSelection: { ...dto.authenticatorSelection, residentKey: "required", requireResidentKey: true },
        hints: ["client-device"],
        attestation: "none",
        extensions: { credProps: true, appidExclude: "https://example.com" },
        mediation: "conditional",
      });
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it.each([
      ["the relying party is null", { rp: null }, "rp"],
      ["the relying party is an array", { rp: [] }, "rp"],
      ["a credential parameter is null", { pubKeyCredParams: [null] }, "pubKeyCredParams.0"],
      ["the extensions are an array", { extensions: [] }, "extensions"],
    ])("refuses options where %s", (_, data, propertyName) => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto(data);
      expect(() => new PasskeyCredentialCreationOptionsEntity(dto)).toThrowEntityValidationError(propertyName, "type");
    });

    it.each([
      ["the relying party has no name", { rp: { id: "example.com" } }],
      ["the user id is a string", { user: { id: "dXNlcg", name: "ada", displayName: "Ada" } }],
      ["the user has no display name", { user: { id: { $bytes: "dXNlcg" }, name: "ada" } }],
      ["the challenge is not base64url", { challenge: { $bytes: "+/+/" } }],
      ["the challenge is padded", { challenge: { $bytes: "AQ==" } }],
      ["the challenge length cannot encode whole bytes", { challenge: { $bytes: "AQIDB" } }],
      ["a credential parameter has no algorithm", { pubKeyCredParams: [{ type: "public-key" }] }],
      ["an algorithm is not an integer", { pubKeyCredParams: [{ type: "public-key", alg: "-7" }] }],
      ["an excluded credential has no id", { excludeCredentials: [{ type: "public-key" }] }],
      ["the prf eval has no first input", { extensions: { prf: { eval: { second: { $bytes: "AQ" } } } } }],
    ])("refuses options where %s", (_, data) => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto(data);
      expect(() => new PasskeyCredentialCreationOptionsEntity(dto)).toThrow(EntityValidationError);
    });

    it.each([
      ["empty", ""],
      ["longer than 64 bytes", "A".repeat(87)],
    ])("refuses a user id that is %s", (_, userId) => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto({
        user: { id: { $bytes: userId }, name: "ada", displayName: "Ada" },
      });
      expect(() => new PasskeyCredentialCreationOptionsEntity(dto)).toThrowEntityValidationError("user.id", "length");
    });

    it("accepts a user id of 64 bytes", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto({
        user: { id: { $bytes: "A".repeat(86) }, name: "ada", displayName: "Ada" },
      });
      expect(new PasskeyCredentialCreationOptionsEntity(dto).userId).toHaveLength(64);
    });

    it.each([
      ["an array", []],
      ["null", null],
    ])("refuses a prf evalByCredential that is %s", (_, evalByCredential) => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto({ extensions: { prf: { evalByCredential } } });
      expect(() => new PasskeyCredentialCreationOptionsEntity(dto)).toThrowEntityValidationError(
        "extensions.prf.evalByCredential",
        "type",
      );
    });

    it("refuses a prf evalByCredential holding a value that is not prf inputs", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto({
        extensions: { prf: { evalByCredential: { AQ: { first: "AQ" } } } },
      });
      expect(() => new PasskeyCredentialCreationOptionsEntity(dto)).toThrow(EntityValidationError);
    });

    it("keeps a prf evalByCredential of prf inputs, without their unknown properties", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialCreationOptionsDto({
        extensions: { prf: { evalByCredential: { AQ: { first: { $bytes: "AQ" }, third: 1 } } } },
      });
      const entity = new PasskeyCredentialCreationOptionsEntity(dto);
      expect(entity.prf).toStrictEqual({ evalByCredential: { AQ: { first: { $bytes: "AQ" } } } });
    });
  });

  describe("PasskeyCredentialCreationOptionsEntity::getters", () => {
    it("gets the options, bytes decoded", () => {
      expect.assertions(11);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
          extensions: { credProps: true, prf: { eval: { first: { $bytes: "AQ" } } } },
        }),
      );
      expect(entity.rpId).toStrictEqual("example.com");
      expect(entity.rpName).toStrictEqual("Example");
      expect(entity.userId).toStrictEqual(new TextEncoder().encode("user-handle-1"));
      expect(entity.userName).toStrictEqual("ada@example.com");
      expect(entity.userDisplayName).toStrictEqual("Ada Lovelace");
      expect(entity.challenge).toStrictEqual(new TextEncoder().encode("challenge-challenge-challenge-12"));
      expect(entity.pubKeyCredParams).toStrictEqual([
        { type: "public-key", alg: -8 },
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ]);
      expect(entity.authenticatorAttachment).toStrictEqual("platform");
      expect(entity.userVerification).toStrictEqual("required");
      expect(entity.isCredPropsRequested).toStrictEqual(true);
      expect(entity.prf).toStrictEqual({ eval: { first: { $bytes: "AQ" } } });
    });

    it("gets the ids of the excluded public key credentials only", () => {
      expect.assertions(1);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({
          excludeCredentials: [
            { type: "public-key", id: { $bytes: "AQI" } },
            { type: "future-type", id: { $bytes: "AwQ" } },
          ],
        }),
      );
      expect(entity.excludeCredentialIds).toStrictEqual([Uint8Array.of(1, 2)]);
    });

    it("gets the defaults of the options the page left out", () => {
      expect.assertions(6);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({
          rp: { name: "Example" },
          excludeCredentials: undefined,
          authenticatorSelection: undefined,
          extensions: undefined,
        }),
      );
      expect(entity.rpId).toBeUndefined();
      expect(entity.excludeCredentialIds).toStrictEqual([]);
      expect(entity.authenticatorAttachment).toBeUndefined();
      expect(entity.userVerification).toStrictEqual("preferred");
      expect(entity.isCredPropsRequested).toStrictEqual(false);
      expect(entity.prf).toBeUndefined();
    });

    it("gets a preferred user verification for an unknown requirement", () => {
      expect.assertions(1);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ authenticatorSelection: { userVerification: "always" } }),
      );
      expect(entity.userVerification).toStrictEqual("preferred");
    });
  });

  describe("PasskeyCredentialCreationOptionsEntity::getNames", () => {
    it("should give the site name, the user name and the display name the site gave", () => {
      expect.assertions(1);
      const entity = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto());
      expect(entity.getNames("example.com")).toStrictEqual({
        name: "Example",
        username: "ada@example.com",
        displayName: "Ada Lovelace",
      });
    });

    it("should name the passkey after the rp id when the site gives no name", () => {
      expect.assertions(1);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "" } }),
      );
      expect(entity.getNames("example.com").name).toStrictEqual("example.com");
    });

    it("should truncate the names to 255 code points", () => {
      expect.assertions(1);
      const entity = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "a".repeat(300) } }),
      );
      expect(entity.getNames("example.com").name).toHaveLength(255);
    });
  });
});
