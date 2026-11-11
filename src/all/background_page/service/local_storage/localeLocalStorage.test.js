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

import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import LocaleLocalStorage, { LOCALE } from "./localeLocalStorage";
import LocaleEntity from "../../model/entity/locale/localeEntity";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("LocaleLocalStorage", () => {
  let account, storage;
  beforeEach(async () => {
    account = new AccountEntity(defaultAccountDto());
    storage = new LocaleLocalStorage(account);
    // flush account related storage before each.
    await storage.flush();
  });

  describe("::constructor", () => {
    it("throws an error if no account is provided.", () => {
      expect.assertions(1);
      expect(() => new LocaleLocalStorage()).toThrow(TypeError);
    });

    it("throws an error if parameter account is not a valid AccountEntity.", () => {
      expect.assertions(1);
      expect(() => new LocaleLocalStorage({})).toThrow(TypeError);
    });
  });

  describe("::key & entityClass", () => {
    it("exposes the expected storage key.", () => {
      expect.assertions(2);
      expect(storage.key).toEqual(LOCALE);
      expect(storage.storageDataKey).toEqual(`${LOCALE}-${account.id}`);
    });

    it("exposes the expected entity class.", () => {
      expect.assertions(1);
      expect(storage.entityClass).toEqual(LocaleEntity);
    });
  });

  describe("::getData", () => {
    it("returns undefined if nothing is stored in the local storage.", async () => {
      expect.assertions(1);
      const result = await storage.getData();
      expect(result).toBeUndefined();
    });

    it("returns content stored in the local storage.", async () => {
      const localeDto = { locale: "fr-FR" };
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageDataKey]: localeDto });
      const result = await storage.getData();
      expect(result).toEqual(localeDto);
    });
  });

  describe("::setData", () => {
    it("stores content in the local storage.", async () => {
      expect.assertions(2);
      const locale = new LocaleEntity({ locale: "fr-FR" });
      await storage.setData(locale);
      // Expect the local storage (mocked here) to be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toEqual(locale.toDto());
      // Expect the get to retrieve the set data.
      const resultGet = await storage.getData();
      expect(resultGet).toEqual(locale.toDto());
    });

    it("throws if no data is given to store.", async () => {
      expect.assertions(2);
      await expect(() => storage.setData()).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });

    it("throws if invalid data is given to store.", async () => {
      expect.assertions(2);
      await expect(() => storage.setData({})).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });
  });

  describe("::flush", () => {
    it("flushes content of the local storage.", async () => {
      expect.assertions(1);
      await storage.setData(new LocaleEntity({ locale: "fr-FR" }));
      await storage.flush();
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });
  });
});
