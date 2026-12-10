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
 * @since         4.1.0
 */
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import AuthModel from "../../model/auth/authModel";
import AuthLogoutService from "passbolt-styleguide/src/shared/services/api/auth/AuthLogoutService";
import PostLogoutService from "../../service/auth/postLogoutService";
import FindAndUpdateActiveSessionSessionStorageService from "../../service/activeSession/findAndUpdateActiveSessionSessionStorageService";
import AccountEntity from "../entity/account/accountEntity";
import { defaultAccountDto } from "../entity/account/accountEntity.test.data";
import PasswordDraftsSessionStorageService from "../../service/sessionStorage/passwordDraftsSessionStorageService";

beforeEach(async () => {
  jest.clearAllMocks();
});

describe("AuthModel", () => {
  describe("AuthModel::logout", () => {
    it("Should call the AuthLogoutService to logout, mark the active session as signed out and dispatch a logout event", async () => {
      expect.assertions(3);
      const apiClientOptions = defaultApiClientOptions();
      const account = new AccountEntity(defaultAccountDto());
      const model = new AuthModel(apiClientOptions, account);

      const logoutServiceSpy = jest.spyOn(AuthLogoutService.prototype, "logout").mockImplementation(() => {});
      const resetAuthenticationSpy = jest
        .spyOn(FindAndUpdateActiveSessionSessionStorageService.prototype, "resetAuthentication")
        .mockResolvedValue();
      const postLogoutSpy = jest.spyOn(PostLogoutService, "exec");

      await model.logout();

      expect(logoutServiceSpy).toHaveBeenCalledTimes(1);
      expect(resetAuthenticationSpy).toHaveBeenCalledTimes(1);
      expect(postLogoutSpy).toHaveBeenCalledTimes(1);
    });

    it("Should flush the password drafts even if the server logout fails", async () => {
      expect.assertions(2);
      const model = new AuthModel(defaultApiClientOptions(), new AccountEntity(defaultAccountDto()));
      jest.spyOn(AuthLogoutService.prototype, "logout").mockRejectedValue(new Error("Server error"));
      jest.spyOn(PasswordDraftsSessionStorageService, "flush");

      await expect(model.logout()).rejects.toThrow("Server error");
      expect(PasswordDraftsSessionStorageService.flush).toHaveBeenCalledTimes(1);
    });
  });
});
