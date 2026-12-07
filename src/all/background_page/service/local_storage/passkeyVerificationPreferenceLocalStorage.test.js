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

import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { defaultPasskeyVerificationPreferenceDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity.test.data";
import PasskeyVerificationPreferenceLocalStorage, {
  PASSKEY_VERIFICATION_PREFERENCE,
} from "./passkeyVerificationPreferenceLocalStorage";
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("PasskeyVerificationPreferenceLocalStorage", () => {
  let account, storage;
  beforeEach(async () => {
    account = new AccountEntity(defaultAccountDto());
    storage = new PasskeyVerificationPreferenceLocalStorage(account);
    // flush account related storage before each.
    await storage.flush();
  });

  describe("::constructor", () => {
    it("throws an error if no account is provided", () => {
      expect.assertions(1);
      expect(() => new PasskeyVerificationPreferenceLocalStorage()).toThrow(TypeError);
    });

    it("throws an error if parameter account is not a valid AccountEntity", () => {
      expect.assertions(1);
      expect(() => new PasskeyVerificationPreferenceLocalStorage({})).toThrow(TypeError);
    });
  });

  describe("::key & entityClass", () => {
    it("exposes the expected storage key", () => {
      expect.assertions(2);
      expect(storage.key).toEqual(PASSKEY_VERIFICATION_PREFERENCE);
      expect(storage.storageDataKey).toEqual(`${PASSKEY_VERIFICATION_PREFERENCE}-${account.id}`);
    });

    it("exposes the expected entity class", () => {
      expect.assertions(1);
      expect(storage.entityClass).toEqual(PasskeyVerificationPreferenceEntity);
    });
  });

  describe("::getData", () => {
    it("returns undefined if nothing is stored in the local storage", async () => {
      expect.assertions(1);
      const result = await storage.getData();
      expect(result).toBeUndefined();
    });

    it("returns content stored in the local storage", async () => {
      const preferenceDto = defaultPasskeyVerificationPreferenceDto();
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageDataKey]: preferenceDto });
      const result = await storage.getData();
      expect(result).toEqual(preferenceDto);
    });
  });

  describe("::setData", () => {
    it("stores content in the local storage", async () => {
      expect.assertions(2);
      const preference = new PasskeyVerificationPreferenceEntity(defaultPasskeyVerificationPreferenceDto());
      await storage.setData(preference);
      // Expect the local storage (mocked here) to be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toEqual(preference.toDto());
      // Expect the get to retrieve the set data.
      const resultGet = await storage.getData();
      expect(resultGet).toEqual(preference.toDto());
    });

    it("throws if no data is given to store", async () => {
      expect.assertions(2);
      await expect(() => storage.setData()).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });

    it("throws if invalid data is given to store", async () => {
      expect.assertions(2);
      await expect(() => storage.setData({})).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });
  });

  describe("::flush", () => {
    it("flushes content of the local storage", async () => {
      expect.assertions(1);
      const preference = new PasskeyVerificationPreferenceEntity(defaultPasskeyVerificationPreferenceDto());
      await storage.setData(preference);
      await storage.flush();
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });
  });
});
