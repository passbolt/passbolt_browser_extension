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
 * @since         4.4.0
 */

import { enableFetchMocks } from "jest-fetch-mock";
import { mockApiResponse, mockApiResponseError } from "../../../../../test/mocks/mockApiResponse";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import RoleEntity from "passbolt-styleguide/src/shared/models/entity/role/roleEntity";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import UpdateUserController from "./updateUserController";
import { defaultUserDto } from "passbolt-styleguide/src/shared/models/entity/user/userEntity.test.data";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import PassboltApiFetchError from "passbolt-styleguide/src/shared/lib/Error/PassboltApiFetchError";
import UserEntity from "../../model/entity/user/userEntity";
import { defaultProfileDto } from "passbolt-styleguide/src/shared/models/entity/profile/ProfileEntity.test.data";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";
import {
  defaultAccountSignature,
  verifyStoredAccountSignature,
  storeActiveAccount,
} from "../../service/local_storage/accountLocalStorage.test.data";

beforeEach(() => {
  enableFetchMocks();
});

describe("UpdateUserController", () => {
  describe("::exec", () => {
    const accountDto = defaultAccountDto();
    accountDto.role_name = RoleEntity.ROLE_ADMIN;
    const account = new AccountEntity(accountDto);

    it("Should update the user given the DTO", async () => {
      expect.assertions(2);

      const expectedDto = defaultUserDto({
        disabled: new Date().toISOString().split(".")[0],
      });

      const expectedRequestDto = JSON.parse(JSON.stringify(expectedDto));
      delete expectedRequestDto.role;
      delete expectedRequestDto.profile.avatar;

      fetch.doMockOnceIf(new RegExp(`/users/${expectedDto.id}.json`), async (req) => {
        const body = JSON.parse(await req.text());
        expect(body).toStrictEqual(expectedRequestDto);
        return mockApiResponse(expectedDto);
      });

      const controller = new UpdateUserController(null, null, defaultApiClientOptions(), account);
      const resultingEntity = await controller.exec(expectedDto);
      expect(resultingEntity).toStrictEqual(new UserEntity(expectedDto));
    });

    it("Should update the names of the active account and sign it when the signed-in user is updated", async () => {
      expect.assertions(3);

      await storeActiveAccount(account);
      const userDto = defaultUserDto({
        id: account.userId,
        profile: defaultProfileDto({ user_id: account.userId, first_name: "Grace", last_name: "Hopper" }),
      });
      fetch.doMockOnceIf(new RegExp(`/users/${userDto.id}.json`), async () => mockApiResponse(userDto));

      const worker = { port: { request: jest.fn() } };
      const controller = new UpdateUserController(worker, null, defaultApiClientOptions(), account);
      jest
        .spyOn(controller.getPassphraseService, "getPassphrase")
        .mockImplementation(async () => pgpKeys.ada.passphrase);
      await controller.exec(userDto);

      expect(controller.getPassphraseService.getPassphrase).toHaveBeenCalledWith(worker);
      const storedAccountDto = await AccountLocalStorage.getActiveAccount();
      expect(storedAccountDto).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        first_name: "Grace",
        last_name: "Hopper",
        signature: expect.any(String),
      });
      expect(await verifyStoredAccountSignature(storedAccountDto)).toBe(true);
    });

    it("Should return the updated user and leave the active account unchanged if the passphrase cannot be obtained", async () => {
      expect.assertions(3);

      await storeActiveAccount(account);
      const userDto = defaultUserDto({
        id: account.userId,
        profile: defaultProfileDto({ user_id: account.userId, first_name: "Grace", last_name: "Hopper" }),
      });
      fetch.doMockOnceIf(new RegExp(`/users/${userDto.id}.json`), async () => mockApiResponse(userDto));

      const error = new Error("The user aborted the passphrase request");
      const controller = new UpdateUserController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.getPassphraseService, "getPassphrase").mockImplementation(async () => {
        throw error;
      });
      const resultingEntity = await controller.exec(userDto);

      expect(resultingEntity).toStrictEqual(new UserEntity(userDto));
      expect(console.error).toHaveBeenCalledWith(error);
      expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual({
        ...account.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
        signature: defaultAccountSignature(),
      });
    });

    it("Should not request the passphrase when another user is updated", async () => {
      expect.assertions(1);

      const userDto = defaultUserDto();
      fetch.doMockOnceIf(new RegExp(`/users/${userDto.id}.json`), async () => mockApiResponse(userDto));

      const controller = new UpdateUserController(null, null, defaultApiClientOptions(), account);
      jest.spyOn(controller.getPassphraseService, "getPassphrase");
      await controller.exec(userDto);

      expect(controller.getPassphraseService.getPassphrase).not.toHaveBeenCalled();
    });

    it("Should throw an error if the user entity cannot validate", async () => {
      expect.assertions(1);

      const wrongDto = defaultUserDto({
        disabled: true,
      });

      const controller = new UpdateUserController(null, null, defaultApiClientOptions(), account);
      try {
        await controller.exec(wrongDto);
      } catch (e) {
        expect(e).toBeInstanceOf(EntityValidationError);
      }
    });

    it("Should throw an error if something wrong happens on the API", async () => {
      expect.assertions(1);

      const dto = defaultUserDto();
      fetch.doMockOnceIf(new RegExp(`/users/${dto.id}.json`), async () =>
        mockApiResponseError(500, "Something went wrong"),
      );

      const controller = new UpdateUserController(null, null, defaultApiClientOptions(), account);
      try {
        await controller.exec(dto);
      } catch (e) {
        expect(e).toBeInstanceOf(PassboltApiFetchError);
      }
    });
  });
});
