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
import PasskeyCredentialRequestOptionsEntity from "./passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "./passkeyCredentialRequestOptionsEntity.test.data";

const SUCCESS_OBJECT_SCENARIOS = [assertEntityProperty.SCENARIO_OBJECT];
const FAIL_OBJECT_SCENARIOS = [
  assertEntityProperty.SCENARIO_STRING,
  assertEntityProperty.SCENARIO_INTEGER,
  assertEntityProperty.SCENARIO_TRUE,
];

describe("PasskeyCredentialRequestOptionsEntity", () => {
  describe("PasskeyCredentialRequestOptionsEntity::getSchema", () => {
    it("schema must validate", () => {
      EntitySchema.validateSchema(
        PasskeyCredentialRequestOptionsEntity.name,
        PasskeyCredentialRequestOptionsEntity.getSchema(),
      );
    });

    it("validates challenge property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialRequestOptionsEntity,
        "challenge",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.required(PasskeyCredentialRequestOptionsEntity, "challenge");
    });

    it("validates rpId property", () => {
      assertEntityProperty.string(PasskeyCredentialRequestOptionsEntity, "rpId");
      assertEntityProperty.notRequired(PasskeyCredentialRequestOptionsEntity, "rpId");
    });

    it("validates allowCredentials property", () => {
      assertEntityProperty.array(PasskeyCredentialRequestOptionsEntity, "allowCredentials");
      assertEntityProperty.notRequired(PasskeyCredentialRequestOptionsEntity, "allowCredentials");
    });

    it("validates userVerification property", () => {
      assertEntityProperty.string(PasskeyCredentialRequestOptionsEntity, "userVerification");
      assertEntityProperty.notRequired(PasskeyCredentialRequestOptionsEntity, "userVerification");
    });

    it("validates extensions property", () => {
      assertEntityProperty.assert(
        PasskeyCredentialRequestOptionsEntity,
        "extensions",
        SUCCESS_OBJECT_SCENARIOS,
        FAIL_OBJECT_SCENARIOS,
        "type",
      );
      assertEntityProperty.notRequired(PasskeyCredentialRequestOptionsEntity, "extensions");
    });
  });

  describe("PasskeyCredentialRequestOptionsEntity::constructor", () => {
    it("works with valid options", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialRequestOptionsDto({
        extensions: { prf: { eval: { first: { $bytes: "AQ" }, second: { $bytes: "Ag" } } } },
      });
      const entity = new PasskeyCredentialRequestOptionsEntity(dto);
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it("works with the minimal options", () => {
      expect.assertions(1);
      const dto = { challenge: { $bytes: "AQID" } };
      const entity = new PasskeyCredentialRequestOptionsEntity(dto);
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it("drops the unknown properties and extensions", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialRequestOptionsDto();
      const entity = new PasskeyCredentialRequestOptionsEntity({
        ...dto,
        timeout: 60000,
        allowCredentials: [{ ...dto.allowCredentials[0], transports: ["internal", "hybrid"] }],
        hints: ["client-device"],
        extensions: { appid: "https://example.com" },
      });
      expect(entity.toDto()).toStrictEqual({ ...dto, extensions: {} });
    });

    it.each([
      ["an allowed credential is null", { allowCredentials: [null] }],
      ["an allowed credential id is a string", { allowCredentials: [{ type: "public-key", id: "AQ" }] }],
      ["the relying party id is not a string", { rpId: 1 }],
      ["the user verification is not a string", { userVerification: null }],
      ["the large blob read is not a boolean", { extensions: { largeBlob: { read: "true" } } }],
    ])("refuses options where %s", (_, data) => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialRequestOptionsDto(data);
      expect(() => new PasskeyCredentialRequestOptionsEntity(dto)).toThrow(EntityValidationError);
    });

    it("refuses allowed credentials that are all of unknown types", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialRequestOptionsDto({
        allowCredentials: [{ type: "other", id: { $bytes: "AQ" } }],
      });
      expect(() => new PasskeyCredentialRequestOptionsEntity(dto)).toThrowEntityValidationError(
        "allowCredentials",
        "type",
      );
    });

    it("accepts an empty list of allowed credentials", () => {
      expect.assertions(1);
      const dto = defaultPasskeyCredentialRequestOptionsDto({ allowCredentials: [] });
      expect(new PasskeyCredentialRequestOptionsEntity(dto).allowCredentialIds).toStrictEqual([]);
    });
  });

  describe("PasskeyCredentialRequestOptionsEntity::getters", () => {
    it("gets the options, bytes decoded", () => {
      expect.assertions(5);
      const entity = new PasskeyCredentialRequestOptionsEntity(
        defaultPasskeyCredentialRequestOptionsDto({ extensions: { prf: { eval: { first: { $bytes: "AQ" } } } } }),
      );
      expect(entity.challenge).toStrictEqual(new TextEncoder().encode("challenge-challenge-challenge-12"));
      expect(entity.rpId).toStrictEqual("example.com");
      expect(entity.allowCredentialIds).toStrictEqual([Uint8Array.from({ length: 16 }, (_, index) => index)]);
      expect(entity.userVerification).toStrictEqual("required");
      expect(entity.prf).toStrictEqual({ eval: { first: { $bytes: "AQ" } } });
    });

    it("gets the large blob inputs and the ids of the allowed public key credentials only", () => {
      expect.assertions(2);
      const entity = new PasskeyCredentialRequestOptionsEntity(
        defaultPasskeyCredentialRequestOptionsDto({
          allowCredentials: [
            { type: "other", id: { $bytes: "AQ" } },
            { type: "public-key", id: { $bytes: "Ag" } },
          ],
          extensions: { largeBlob: { read: true } },
        }),
      );
      expect(entity.largeBlob).toStrictEqual({ read: true });
      expect(entity.allowCredentialIds).toStrictEqual([Uint8Array.of(2)]);
    });

    it("gets the defaults of the options the page left out", () => {
      expect.assertions(5);
      const entity = new PasskeyCredentialRequestOptionsEntity({ challenge: { $bytes: "AQID" } });
      expect(entity.rpId).toBeUndefined();
      expect(entity.allowCredentialIds).toStrictEqual([]);
      expect(entity.largeBlob).toBeUndefined();
      expect(entity.userVerification).toStrictEqual("preferred");
      expect(entity.prf).toBeUndefined();
    });
  });
});
