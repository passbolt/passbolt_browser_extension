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
 * @since         6.0.0
 */
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import UserPassphraseRequiredError from "passbolt-styleguide/src/shared/error/userPassphraseRequiredError";

import { defaultTagDto } from "../../model/entity/tag/tagEntity.test.data";
import TagEntity from "../../model/entity/tag/tagEntity";
import UpdateTagController from "./updateTagController";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";

describe("UpdateTagController", () => {
  const account = new AccountEntity(defaultAccountDto());
  let tagDto, tag;

  beforeEach(() => {
    jest.restoreAllMocks();

    tagDto = defaultTagDto();
    tag = new TagEntity(tagDto);
  });

  describe("::exec", () => {
    it("should update a tag", async () => {
      expect.assertions(2);

      const controller = new UpdateTagController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.updateTagService, "update").mockResolvedValue(tag);

      const result = await controller.exec(tagDto);

      expect(controller.updateTagService.update).toHaveBeenCalledWith(tag);
      expect(result).toEqual(tag);
    });

    it("should call the service a second time with the passphrase if the first time it failed", async () => {
      expect.assertions(4);

      const passphrase = "passphrase";
      const controller = new UpdateTagController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.getPassphraseService, "getPassphrase").mockResolvedValue(passphrase);
      jest
        .spyOn(controller.updateTagService, "update")
        .mockRejectedValueOnce(new UserPassphraseRequiredError())
        .mockResolvedValueOnce(tag);

      const result = await controller.exec(tagDto);

      expect(controller.updateTagService.update).toHaveBeenCalledTimes(2);
      expect(controller.updateTagService.update).toHaveBeenCalledWith(tag);
      expect(controller.updateTagService.update).toHaveBeenCalledWith(tag, passphrase);
      expect(result).toEqual(tag);
    });

    it("should throw EntityValidationError if provided dto is malformed", async () => {
      expect.assertions(2);

      const controller = new UpdateTagController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.updateTagService, "update").mockResolvedValue(tag);

      try {
        await controller.exec(defaultTagDto({ id: null }));
      } catch (error) {
        expect(error).toBeInstanceOf(EntityValidationError);
      }

      expect(controller.updateTagService.update).not.toHaveBeenCalled();
    });

    it("should not catch errors", async () => {
      expect.assertions(1);

      const expectedError = new Error("Something went wrong!");
      const controller = new UpdateTagController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.updateTagService, "update").mockRejectedValue(expectedError);

      try {
        await controller.exec(tagDto);
      } catch (error) {
        expect(error).toStrictEqual(expectedError);
      }
    });
  });
});
