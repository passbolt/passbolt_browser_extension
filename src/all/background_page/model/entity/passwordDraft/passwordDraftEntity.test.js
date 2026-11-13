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
import EntitySchema from "passbolt-styleguide/src/shared/models/entity/abstract/entitySchema";
import * as assertEntityProperty from "passbolt-styleguide/test/assert/assertEntityProperty";
import PasswordDraftEntity from "./passwordDraftEntity";
import { defaultPasswordDraftDto } from "./passwordDraftEntity.test.data";

describe("PasswordDraftEntity", () => {
  describe("PasswordDraftEntity::getSchema", () => {
    it("schema must validate", () => {
      EntitySchema.validateSchema(PasswordDraftEntity.name, PasswordDraftEntity.getSchema());
    });

    it("validates id property", () => {
      assertEntityProperty.uuid(PasswordDraftEntity, "id");
      assertEntityProperty.required(PasswordDraftEntity, "id");
    });

    it("validates name property", () => {
      assertEntityProperty.string(PasswordDraftEntity, "name");
      assertEntityProperty.maxLength(PasswordDraftEntity, "name", 255);
      assertEntityProperty.required(PasswordDraftEntity, "name");
    });

    it("validates uri property", () => {
      assertEntityProperty.string(PasswordDraftEntity, "uri");
      assertEntityProperty.maxLength(PasswordDraftEntity, "uri", 1024);
      assertEntityProperty.required(PasswordDraftEntity, "uri");
    });

    it("validates username property", () => {
      assertEntityProperty.string(PasswordDraftEntity, "username");
      assertEntityProperty.maxLength(PasswordDraftEntity, "username", 255);
      assertEntityProperty.required(PasswordDraftEntity, "username");
    });

    it("validates armored_password property", () => {
      const successScenarios = [{ scenario: "an armored message", value: defaultPasswordDraftDto().armored_password }];
      const failScenarios = [{ scenario: "a clear password", value: "generated-password" }];
      assertEntityProperty.assert(PasswordDraftEntity, "armored_password", successScenarios, failScenarios, "pattern");
      assertEntityProperty.required(PasswordDraftEntity, "armored_password");
    });

    it("validates password_digest property", () => {
      const successScenarios = [{ scenario: "a SHA-512 hex digest", value: "a".repeat(128) }];
      const failScenarios = [
        { scenario: "a too short digest", value: "a".repeat(127) },
        { scenario: "a non hex digest", value: "z".repeat(128) },
      ];
      assertEntityProperty.assert(PasswordDraftEntity, "password_digest", successScenarios, failScenarios, "pattern");
      assertEntityProperty.required(PasswordDraftEntity, "password_digest");
    });

    it("validates created_at property", () => {
      assertEntityProperty.dateTime(PasswordDraftEntity, "created_at");
      assertEntityProperty.required(PasswordDraftEntity, "created_at");
    });
  });

  describe("PasswordDraftEntity::getters", () => {
    it("returns the draft properties", () => {
      expect.assertions(7);
      const dto = defaultPasswordDraftDto({ username: "ada@passbolt.com" });
      const entity = new PasswordDraftEntity(dto);
      expect(entity.id).toEqual(dto.id);
      expect(entity.name).toEqual(dto.name);
      expect(entity.uri).toEqual(dto.uri);
      expect(entity.username).toEqual("ada@passbolt.com");
      expect(entity.armoredPassword).toEqual(dto.armored_password);
      expect(entity.passwordDigest).toEqual(dto.password_digest);
      expect(entity.createdAt).toEqual(dto.created_at);
    });
  });
});
