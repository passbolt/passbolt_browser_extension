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
 * @since         5.7.0
 */

import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import FavoriteResourceService from "../../service/favorite/favoriteResourceService";
import { defaultResourceDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import UnfavoriteResourceController from "./unfavoriteResourceController";
import UserPassphraseRequiredError from "passbolt-styleguide/src/shared/error/userPassphraseRequiredError";

describe("FavoriteResourceController", () => {
  let controller;

  beforeEach(() => {
    const account = new AccountEntity(defaultAccountDto());
    const apiClientOptions = defaultApiClientOptions();
    controller = new UnfavoriteResourceController(null, null, apiClientOptions, account);
  });
  describe("UnfavoriteResourceController::exec", () => {
    it("Should call the removeResourceFromFavorite and emit a success message", async () => {
      expect.assertions(1);
      const resourceDto = defaultResourceDto();
      jest.spyOn(FavoriteResourceService.prototype, "removeResourceFromFavorite").mockImplementationOnce(() => {});

      await controller.exec(resourceDto.id);

      expect(FavoriteResourceService.prototype.removeResourceFromFavorite).toHaveBeenCalledWith(resourceDto.id);
    });

    it("Should call the removeResourceFromFavorite a second time with the passphrase if the first time it failed", async () => {
      expect.assertions(2);
      const resourceDto = defaultResourceDto();
      const passphrase = "passphrase";
      jest.spyOn(controller.getPassphraseService, "getPassphrase").mockResolvedValue(passphrase);
      jest
        .spyOn(FavoriteResourceService.prototype, "removeResourceFromFavorite")
        .mockRejectedValueOnce(new UserPassphraseRequiredError())
        .mockResolvedValueOnce();

      await controller.exec(resourceDto.id);

      expect(FavoriteResourceService.prototype.removeResourceFromFavorite).toHaveBeenCalledWith(resourceDto.id);
      expect(FavoriteResourceService.prototype.removeResourceFromFavorite).toHaveBeenCalledWith(
        resourceDto.id,
        passphrase,
      );
    });
  });
});
