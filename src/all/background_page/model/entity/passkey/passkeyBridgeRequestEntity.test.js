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
import PasskeyBridgeRequestEntity from "./passkeyBridgeRequestEntity";
import { PASSKEY_PROTOCOL_VERSION, PASSKEY_REQUEST_TYPE } from "../../../../common/passkey/passkeyBridgeProtocol";
import { defaultPasskeyRequestDto } from "../../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PasskeyBridgeRequestEntity", () => {
  describe("PasskeyBridgeRequestEntity::getSchema", () => {
    it("schema must validate", () => {
      EntitySchema.validateSchema(PasskeyBridgeRequestEntity.name, PasskeyBridgeRequestEntity.getSchema());
    });

    it("validates type property", () => {
      assertEntityProperty.string(PasskeyBridgeRequestEntity, "type");
      assertEntityProperty.required(PasskeyBridgeRequestEntity, "type");
      assertEntityProperty.enumeration(
        PasskeyBridgeRequestEntity,
        "type",
        [PASSKEY_REQUEST_TYPE],
        ["passbolt.passkey.answer", "cancel"],
      );
    });

    it("validates version property", () => {
      assertEntityProperty.required(PasskeyBridgeRequestEntity, "version");
      assertEntityProperty.enumeration(PasskeyBridgeRequestEntity, "version", [PASSKEY_PROTOCOL_VERSION], [0, 2]);
    });

    it("validates requestType property", () => {
      assertEntityProperty.string(PasskeyBridgeRequestEntity, "requestType");
      assertEntityProperty.required(PasskeyBridgeRequestEntity, "requestType");
      assertEntityProperty.enumeration(PasskeyBridgeRequestEntity, "requestType", ["create", "get"], ["store"]);
    });

    it("validates mediation property", () => {
      assertEntityProperty.string(PasskeyBridgeRequestEntity, "mediation");
      assertEntityProperty.notRequired(PasskeyBridgeRequestEntity, "mediation");
      assertEntityProperty.enumeration(
        PasskeyBridgeRequestEntity,
        "mediation",
        ["silent", "optional", "conditional", "required"],
        ["immediate"],
      );
    });

    it("validates publicKey property", () => {
      assertEntityProperty.required(PasskeyBridgeRequestEntity, "publicKey");
    });
  });

  describe("PasskeyBridgeRequestEntity::constructor", () => {
    it("works with a valid request", () => {
      expect.assertions(1);
      const dto = defaultPasskeyRequestDto();
      const entity = new PasskeyBridgeRequestEntity(dto);
      expect(entity.toDto()).toStrictEqual(dto);
    });

    it("works without mediation", () => {
      expect.assertions(1);
      const dto = defaultPasskeyRequestDto();
      delete dto.mediation;
      expect(new PasskeyBridgeRequestEntity(dto).toDto()).toStrictEqual(dto);
    });

    it("drops the fields the schema does not define", () => {
      expect.assertions(1);
      const entity = new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto({ origin: "https://bank.com" }));
      expect(entity.toDto().origin).toBeUndefined();
    });

    it.each([
      ["a string", "rpId=webauthn.io"],
      ["null", null],
      ["an array", [{ rpId: "webauthn.io" }]],
    ])("refuses public key options that are %s", (_, publicKey) => {
      expect.assertions(1);
      const dto = defaultPasskeyRequestDto({ publicKey: publicKey });
      expect(() => new PasskeyBridgeRequestEntity(dto)).toThrow(EntityValidationError);
    });
  });

  describe("PasskeyBridgeRequestEntity::getters", () => {
    it("exposes the request type, mediation and public key options", () => {
      expect.assertions(3);
      const entity = new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto());
      expect(entity.requestType).toBe("get");
      expect(entity.mediation).toBe("conditional");
      expect(entity.publicKey).toStrictEqual({ rpId: "webauthn.io" });
    });
  });
});
