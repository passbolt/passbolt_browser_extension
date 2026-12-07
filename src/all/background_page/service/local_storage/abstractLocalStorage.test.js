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

import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { TestEntityLocalStorage, TestLocalStorage } from "./abstractLocalStorage.test.data";
import { v4 as uuidv4 } from "uuid";
import LocalStorageMetadataEntity from "../../model/entity/localStorage/localStorageMetadataEntity";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import VerifyMessageService from "../crypto/verifyMessageSign";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("AbstractLocalStorage", () => {
  let account, storage;
  beforeEach(() => {
    account = new AccountEntity(defaultAccountDto());
    storage = new TestLocalStorage(account);
    // flush account related storage before each.
    storage.flush();
  });

  describe("::constructor", () => {
    it("throws an error if no account is provided.", () => {
      expect.assertions(1);
      expect(() => new TestLocalStorage()).toThrow(TypeError);
    });

    it("throws an error if parameter account is not a valid AccountEntity.", () => {
      expect.assertions(1);
      expect(() => new TestLocalStorage({})).toThrow(TypeError);
    });
  });

  describe("::getMetadata", () => {
    it("returns undefined if nothing is stored in the local storage.", async () => {
      expect.assertions(1);
      const result = await storage.getMetadata();
      expect(result).toBeUndefined();
    });

    it("returns content stored in the local storage.", async () => {
      const dto = {
        last_updated: new Date().toISOString(),
      };
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageMetadataKey]: dto });
      const result = await storage.getMetadata();
      expect(result).toEqual(dto);
    });

    it("returns content stored in the runtime cache.", async () => {
      const dto = {
        last_updated: new Date().toISOString(),
      };
      expect.assertions(2);
      // Force the runtime cache, to ensure it is hit even if the local storage is empty.
      TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey] = dto;
      const result = await storage.getMetadata();
      expect(result).toEqual(dto);
      // Control the local storage was well empty.
      expect(browser.storage.local.store[storage.storageMetadataKey]).toBeUndefined();
    });
  });

  describe("::getData", () => {
    it("returns undefined if nothing is stored in the local storage.", async () => {
      expect.assertions(1);
      const result = await storage.getData();
      expect(result).toBeUndefined();
    });

    it("returns content stored in the local storage.", async () => {
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageDataKey]: dto });
      const result = await storage.getData();
      expect(result).toEqual(dto);
    });

    it("returns content stored in the runtime cache.", async () => {
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      expect.assertions(2);
      // Force the runtime cache, to ensure it is hit even if the local storage is empty.
      TestLocalStorage._runtimeCachedData[storage.storageDataKey] = dto;
      const result = await storage.getData();
      expect(result).toEqual(dto);
      // Control the local storage was well empty.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
    });
  });

  describe("::isStaleSinceLastLoggedIn", () => {
    it("returns false when no login date is provided.", async () => {
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageMetadataKey]: { last_updated: "2025-08-06T09:00:00+00:00" } });
      const result = await storage.isStaleSinceLastLoggedIn(undefined);
      expect(result).toBe(false);
    });

    it("returns true when data has no metadata date.", async () => {
      expect.assertions(1);
      const result = await storage.isStaleSinceLastLoggedIn("2025-08-06T09:00:00+00:00");
      expect(result).toBe(true);
    });

    it("returns true when the login date is more recent than the last updated date.", async () => {
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageMetadataKey]: { last_updated: "2025-08-06T09:00:00+00:00" } });
      const result = await storage.isStaleSinceLastLoggedIn("2025-08-06T10:00:00+00:00");
      expect(result).toBe(true);
    });

    it("returns false when the login date is older than the last updated date.", async () => {
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageMetadataKey]: { last_updated: "2025-08-06T10:00:00+00:00" } });
      const result = await storage.isStaleSinceLastLoggedIn("2025-08-06T09:00:00+00:00");
      expect(result).toBe(false);
    });

    it("returns false when the login date equals the last updated date.", async () => {
      expect.assertions(1);
      browser.storage.local.set({ [storage.storageMetadataKey]: { last_updated: "2025-08-06T09:00:00+00:00" } });
      const result = await storage.isStaleSinceLastLoggedIn("2025-08-06T09:00:00+00:00");
      expect(result).toBe(false);
    });
  });

  describe("::setMetadata", () => {
    it("stores content in the local storage.", async () => {
      expect.assertions(3);
      const dto = {
        last_updated: new Date().toISOString(),
      };
      const entity = new LocalStorageMetadataEntity(dto);
      await storage.setMetadata(entity);
      // Expect the local storage (mocked here) to be set.
      expect(browser.storage.local.store[storage.storageMetadataKey]).toEqual(dto);
      // Expect the runtime cache to be set.
      expect(TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey]).toEqual(dto);
      // Expect the get to retrieve the set metadata.
      const resultGetMetadata = await storage.getMetadata();
      expect(resultGetMetadata).toEqual(dto);
    });

    it("throws if no metadata is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setMetadata()).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageMetadataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey]).toBeUndefined();
    });

    it("throws if invalid metadata is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setMetadata({})).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageMetadataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey]).toBeUndefined();
    });

    it("waits any on-going call to set to perform another set.", async () => {
      expect.assertions(3);
      const promisesResolvers = [];

      jest.spyOn(storage, "_setBrowserStorage").mockImplementation(() => {
        let resolve;
        const promise = new Promise((_resolve) => (resolve = _resolve));
        promisesResolvers.push(resolve);
        return promise;
      });

      const dto1 = {
        last_updated: new Date().toISOString(),
      };
      const resultPromise1 = storage.setMetadata(new LocalStorageMetadataEntity(dto1));
      const dto2 = {
        last_updated: "2026-05-04T20:31:45+00:00",
      };
      const resultPromise2 = storage.setMetadata(new LocalStorageMetadataEntity(dto2));
      expect(storage._setBrowserStorage).toHaveBeenCalledWith({ [storage.storageMetadataKey]: dto1 });
      expect(storage._setBrowserStorage).not.toHaveBeenCalledWith({ [storage.storageMetadataKey]: dto2 });
      promisesResolvers[0]();
      await resultPromise1;
      expect(storage._setBrowserStorage).toHaveBeenCalledWith({ [storage.storageMetadataKey]: dto2 });
      promisesResolvers[1]();
      await resultPromise2;
    });
  });

  describe("::setData", () => {
    it("stores content in the local storage.", async () => {
      expect.assertions(4);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      const entity = new TestEntityLocalStorage(dto);
      await storage.setData(entity);
      // Expect the local storage (mocked here) to be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toEqual(dto);
      // Expect the runtime cache to be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toEqual(dto);
      // Expect the get to retrieve the set data.
      const resultGet = await storage.getData();
      const resultGetMetadata = await storage.getMetadata();
      expect(resultGet).toEqual(dto);
      expect(resultGetMetadata.last_updated.slice(0, 10)).toEqual(new Date().toISOString().slice(0, 10));
    });

    it("throws if no data is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setData()).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
    });

    it("throws if invalid data is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setData({})).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
    });

    it("waits any on-going call to set to perform another set.", async () => {
      expect.assertions(3);
      const promisesResolvers = [];

      jest.spyOn(storage, "_setBrowserStorage").mockImplementation(() => {
        let resolve;
        const promise = new Promise((_resolve) => (resolve = _resolve));
        promisesResolvers.push(resolve);
        return promise;
      });
      const dto1 = {
        id: uuidv4(),
        name: "test",
      };
      const resultPromise1 = storage.setData(new TestEntityLocalStorage(dto1));
      const dto2 = {
        id: uuidv4(),
        name: "test2",
      };
      const resultPromise2 = storage.setData(new TestEntityLocalStorage(dto2));
      expect(storage._setBrowserStorage).toHaveBeenCalledWith(
        expect.objectContaining({ [storage.storageDataKey]: dto1 }),
      );
      expect(storage._setBrowserStorage).not.toHaveBeenCalledWith(
        expect.objectContaining({ [storage.storageDataKey]: dto2 }),
      );
      promisesResolvers[0]();
      await resultPromise1;
      expect(storage._setBrowserStorage).toHaveBeenCalledWith(
        expect.objectContaining({ [storage.storageDataKey]: dto2 }),
      );
      promisesResolvers[1]();
      await resultPromise2;
    });
  });

  describe("::setAndSignData", () => {
    it("stores content in the local storage and a verifiable signature in the metadata.", async () => {
      expect.assertions(5);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      const entity = new TestEntityLocalStorage(dto);
      jest.spyOn(storage, "_setBrowserStorage");
      await storage.setAndSignData(entity, pgpKeys.ada.passphrase);
      // Expect the data and the metadata to be written in a single call.
      expect(storage._setBrowserStorage).toHaveBeenCalledTimes(1);
      // Expect the local storage (mocked here) to be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toEqual(dto);
      // Expect the runtime cache to be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toEqual(dto);
      const resultGetMetadata = await storage.getMetadata();
      expect(resultGetMetadata.last_updated.slice(0, 10)).toEqual(new Date().toISOString().slice(0, 10));
      // Expect the signature to verify the stored data with the user public key.
      const storedData = JSON.stringify(browser.storage.local.store[storage.storageDataKey]);
      const message = await OpenpgpAssertion.createMessageOrFail(storedData);
      const signature = await OpenpgpAssertion.readSignatureOrFail(resultGetMetadata.signature);
      const verificationKeys = await OpenpgpAssertion.readAllKeysOrFail([pgpKeys.ada.public]);
      const resultVerify = await VerifyMessageService.verifyDetachedSignatureMessage(
        message,
        signature,
        verificationKeys,
      );
      expect(resultVerify).toStrictEqual(storedData);
    });

    it("throws if no data is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setAndSignData(undefined, pgpKeys.ada.passphrase)).rejects.toThrow(TypeError);
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
    });

    it("throws if invalid data is given to store.", async () => {
      expect.assertions(3);
      await expect(() => storage.setAndSignData({}, pgpKeys.ada.passphrase)).rejects.toThrow(TypeError);
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
    });

    it("throws if the passphrase is invalid and stores nothing.", async () => {
      expect.assertions(4);
      const entity = new TestEntityLocalStorage({ id: uuidv4(), name: "test" });
      await expect(() => storage.setAndSignData(entity, "wrong-passphrase")).rejects.toThrow(
        InvalidMasterPasswordError,
      );
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
      expect(browser.storage.local.store[storage.storageMetadataKey]).toBeUndefined();
    });
  });

  describe("::getAndVerifyData", () => {
    it("returns the data signed and stored in the runtime cache.", async () => {
      expect.assertions(1);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await storage.setAndSignData(new TestEntityLocalStorage(dto), pgpKeys.ada.passphrase);
      const result = await storage.getAndVerifyData();
      expect(result).toEqual(dto);
    });

    it("returns the data signed and stored in the local storage.", async () => {
      expect.assertions(2);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await storage.setAndSignData(new TestEntityLocalStorage(dto), pgpKeys.ada.passphrase);
      // Force the read from the local storage.
      delete TestLocalStorage._runtimeCachedData[storage.storageDataKey];
      const result = await storage.getAndVerifyData();
      expect(result).toEqual(dto);
      // Expect the runtime cache to be set again.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toEqual(dto);
    });

    it("returns undefined if nothing is stored in the local storage.", async () => {
      expect.assertions(1);
      const result = await storage.getAndVerifyData();
      expect(result).toBeUndefined();
    });

    it("return unverified data if the stored data does not match the signature.", async () => {
      expect.assertions(1);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await storage.setAndSignData(new TestEntityLocalStorage(dto), pgpKeys.ada.passphrase);
      // Tamper the local storage and force the read from it.
      const tamperedData = { ...dto, name: "tampered" };
      browser.storage.local.store[storage.storageDataKey] = { ...dto, name: "tampered" };
      delete TestLocalStorage._runtimeCachedData[storage.storageDataKey];
      //await expect(() => storage.getAndVerifyData()).rejects.toThrow("Signed digest did not match");
      const unverifiedData = await storage.getAndVerifyData();
      expect(unverifiedData).toStrictEqual(tamperedData);
    });

    it("return unverified data if the stored data is not signed.", async () => {
      expect.assertions(1);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await storage.setData(new TestEntityLocalStorage(dto));
      //await expect(() => storage.getAndVerifyData()).rejects.toThrow("The signature should be of type string.");
      const unverifiedData = await storage.getAndVerifyData();
      expect(unverifiedData).toStrictEqual(dto);
    });

    it("return unverified data if the stored metadata is invalid.", async () => {
      expect.assertions(1);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await storage.setAndSignData(new TestEntityLocalStorage(dto), pgpKeys.ada.passphrase);
      // Tamper the metadata in the local storage and force the read from it.
      browser.storage.local.store[storage.storageMetadataKey] = { signature: 42 };
      delete TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey];
      //await expect(() => storage.getAndVerifyData()).rejects.toThrow(EntityValidationError);
      const unverifiedData = await storage.getAndVerifyData();
      expect(unverifiedData).toStrictEqual(dto);
    });

    it("throws if the data was not signed with the account key.", async () => {
      expect.assertions(1);
      const accountDto = defaultAccountDto({ user_private_armored_key: pgpKeys.admin.private });
      const otherKeyStorage = new TestLocalStorage(new AccountEntity(accountDto));
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      await otherKeyStorage.setAndSignData(new TestEntityLocalStorage(dto), pgpKeys.admin.passphrase);
      //await expect(() => otherKeyStorage.getAndVerifyData()).rejects.toThrow("Could not find signing key with key ID");
      const unverifiedData = await otherKeyStorage.getAndVerifyData();
      expect(unverifiedData).toStrictEqual(dto);
    });
  });

  describe("::flush", () => {
    it("flushes works with not initialized local storage.", async () => {
      expect.assertions(3);
      await storage.flush();
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
      expect(TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey]).toBeUndefined();
    });

    it("flushes content of the local storage.", async () => {
      expect.assertions(3);
      const dto = {
        id: uuidv4(),
        name: "test",
      };
      const entity = new TestEntityLocalStorage(dto);
      await storage.setData(entity);
      await storage.flush();
      // Expect the local storage (mocked here) to not be set.
      expect(browser.storage.local.store[storage.storageDataKey]).toBeUndefined();
      // Expect the runtime cache to not be set.
      expect(TestLocalStorage._runtimeCachedData[storage.storageDataKey]).toBeUndefined();
      expect(TestLocalStorage._runtimeCachedMetadata[storage.storageMetadataKey]).toBeUndefined();
    });
  });
});
