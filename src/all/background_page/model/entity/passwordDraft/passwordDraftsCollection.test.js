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
import PasswordDraftEntity from "./passwordDraftEntity";
import PasswordDraftsCollection from "./passwordDraftsCollection";
import { defaultPasswordDraftDto } from "./passwordDraftEntity.test.data";

describe("PasswordDraftsCollection", () => {
  describe("PasswordDraftsCollection::constructor", () => {
    it("schema must validate", () => {
      EntitySchema.validateSchema(PasswordDraftsCollection.name, PasswordDraftsCollection.getSchema());
    });

    it("works if valid DTOs are provided", () => {
      expect.assertions(3);
      const dtos = [defaultPasswordDraftDto(), defaultPasswordDraftDto({ uri: "https://signup.example.com/join" })];
      const collection = new PasswordDraftsCollection(dtos);
      expect(collection).toHaveLength(2);
      expect(collection.toDto()).toEqual(dtos);
      expect(collection.passwordDrafts[0]).toBeInstanceOf(PasswordDraftEntity);
    });

    it("works with an empty array", () => {
      expect.assertions(1);
      expect(new PasswordDraftsCollection([])).toHaveLength(0);
    });

    it("should throw if the collection schema does not validate", () => {
      expect.assertions(1);
      expect(() => new PasswordDraftsCollection({})).toThrowEntityValidationError("items");
    });

    it("should throw if one of data item does not validate the entity schema", () => {
      expect.assertions(1);
      const dtos = [defaultPasswordDraftDto(), defaultPasswordDraftDto({ armored_password: "generated-password" })];
      expect(() => new PasswordDraftsCollection(dtos)).toThrowCollectionValidationError("1.armored_password.pattern");
    });

    it("should throw if one of data item does not validate the unique id build rule", () => {
      expect.assertions(1);
      const dto1 = defaultPasswordDraftDto();
      const dto2 = defaultPasswordDraftDto({ id: dto1.id, uri: "https://signup.example.com/join" });
      expect(() => new PasswordDraftsCollection([dto1, dto2])).toThrowCollectionValidationError("1.id.unique");
    });

    it("should throw if one of data item does not validate the unique uri build rule", () => {
      expect.assertions(1);
      const dtos = [defaultPasswordDraftDto(), defaultPasswordDraftDto()];
      expect(() => new PasswordDraftsCollection(dtos)).toThrowCollectionValidationError("1.uri.unique");
    });
  });
});
