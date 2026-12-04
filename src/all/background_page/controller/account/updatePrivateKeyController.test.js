/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2022 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         3.6.3
 */
import "../../../../../test/mocks/mockSsoDataStorage";
import "../../../../../test/mocks/mockCryptoKey";
import { v4 as uuidv4 } from "uuid";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import MockExtension from "../../../../../test/mocks/mockExtension";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import DecryptPrivateKeyService from "../../service/crypto/decryptPrivateKeyService";
import UpdatePrivateKeyController from "./updatePrivateKeyController";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import FileService from "../../service/file/fileService";
import SsoDataStorage from "../../service/indexedDB_storage/ssoDataStorage";
import { clientSsoKit } from "../../model/entity/sso/ssoKitClientPart.test.data";
import GenerateSsoKitService from "../../service/sso/generateSsoKitService";
import { anonymousSiteSettings } from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import GetOrFindSiteSettingsService from "../../service/siteSettings/getOrFindSiteSettingsService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import { mockApiResponse, mockApiResponseError } from "../../../../../test/mocks/mockApiResponse";
import { enableFetchMocks } from "jest-fetch-mock";
import SsoKitClientPartEntity from "../../model/entity/sso/ssoKitClientPartEntity";
import SsoKitServerPartEntity from "../../model/entity/sso/ssoKitServerPartEntity";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";
import InvalidMasterPasswordError from "../../error/invalidMasterPasswordError";
import { generateSsoKitServerData } from "../../model/entity/sso/ssoKitServerPart.test.data";
import AccountLocalStorage from "../../service/local_storage/accountLocalStorage";
import Keyring from "../../model/keyring";
import { storeActiveAccount, writeStoredAccounts } from "../../service/local_storage/accountLocalStorage.test.data";

const mockedSaveFile = jest.spyOn(FileService, "saveFile");

beforeEach(() => {
  enableFetchMocks();
  jest.clearAllMocks();
  fetch.resetMocks();
});

describe("UpdatePrivateKeyController", () => {
  const account = new AccountEntity(defaultAccountDto());
  const mockOrganisationSettingCall = (ssoEnabled = false) => {
    const organizationSettings = anonymousSiteSettings();
    if (ssoEnabled) {
      organizationSettings.passbolt.plugins.sso = { enabled: true };
    }
    jest
      .spyOn(GetOrFindSiteSettingsService.prototype, "getOrFind")
      .mockImplementation(() => new SiteSettingsEntity(organizationSettings));
  };

  describe("UpdatePrivateKeyController::exec", () => {
    it("Should trigger the download of the recovery kit with the new passphrase.", async () => {
      expect.assertions(4);

      await MockExtension.withConfiguredAccount();
      mockOrganisationSettingCall();
      mockedSaveFile.mockImplementation(async (fileName, fileContent, fileContentType, workerTabId) => {
        expect(fileName).toStrictEqual("passbolt-recovery-kit.asc");
        expect(fileContentType).toStrictEqual("text/plain");
        expect(workerTabId).toStrictEqual(worker.tab.id);

        const key = await OpenpgpAssertion.readKeyOrFail(fileContent);
        OpenpgpAssertion.assertEncryptedPrivateKey(key);

        const decryptedPrivateKey = await DecryptPrivateKeyService.decrypt(key, newPassphrase);
        expect(decryptedPrivateKey).toBeTruthy();
      });

      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      const oldPassphrase = pgpKeys.ada.passphrase;
      const newPassphrase = "newPassphrase";
      await controller.exec(oldPassphrase, newPassphrase);
    });

    it("Should store the private key encrypted with the new passphrase in the account local storage, signed with it.", async () => {
      expect.assertions(3);
      await MockExtension.withConfiguredAccount();
      await storeActiveAccount(account);
      mockOrganisationSettingCall();
      mockedSaveFile.mockImplementation(async () => {});
      const newPassphrase = "newPassphrase";
      const controller = new UpdatePrivateKeyController(
        { tab: { id: uuidv4() } },
        null,
        defaultApiClientOptions(),
        account,
      );

      await controller.exec(pgpKeys.ada.passphrase, newPassphrase);

      // The signature verifies, and the stored key is the one the new passphrase decrypts, as the sign-in requires.
      const storedAccountDto = await AccountLocalStorage.getAndVerifyActiveAccount();
      await expect(
        DecryptPrivateKeyService.decryptArmoredKey(storedAccountDto.user_private_armored_key, newPassphrase),
      ).resolves.toBeDefined();
      await expect(
        DecryptPrivateKeyService.decryptArmoredKey(storedAccountDto.user_private_armored_key, pgpKeys.ada.passphrase),
      ).rejects.toThrow(InvalidMasterPasswordError);
      expect(storedAccountDto.user_private_armored_key).toStrictEqual(new Keyring().findPrivate().armoredKey);
    });

    // TODO active the test when account verify is mandatory
    it.skip("Should leave the passphrase unchanged if the account local storage cannot be updated.", async () => {
      expect.assertions(3);
      await MockExtension.withConfiguredAccount();
      const storedAccountDto = await storeActiveAccount(account);
      await writeStoredAccounts([{ ...storedAccountDto, server_public_armored_key: pgpKeys.admin.public }]);
      mockOrganisationSettingCall();
      mockedSaveFile.mockImplementation(async () => {});
      const controller = new UpdatePrivateKeyController(
        { tab: { id: uuidv4() } },
        null,
        defaultApiClientOptions(),
        account,
      );

      await expect(controller.exec(pgpKeys.ada.passphrase, "newPassphrase")).rejects.toThrow(
        "Signed digest did not match",
      );

      // The keyring still holds the key of the old passphrase and no recovery kit was downloaded.
      await expect(
        DecryptPrivateKeyService.decryptArmoredKey(new Keyring().findPrivate().armoredKey, pgpKeys.ada.passphrase),
      ).resolves.toBeDefined();
      expect(mockedSaveFile).not.toHaveBeenCalled();
    });

    it("Should throw an error if no passphrase is provided.", async () => {
      expect.assertions(2);
      await MockExtension.withConfiguredAccount();
      const controller = new UpdatePrivateKeyController(null, null, defaultApiClientOptions(), account);

      const nullPassphrase = null;
      const stringPassphrase = "stringPassphrase";
      const expectedError = new Error("The old and new passphrase have to be string");
      try {
        await controller.exec(nullPassphrase, stringPassphrase);
      } catch (e) {
        expect(e).toStrictEqual(expectedError);
      }

      try {
        await controller.exec(stringPassphrase, nullPassphrase);
      } catch (e) {
        expect(e).toStrictEqual(expectedError);
      }
    });

    it("Should throw an error if passphrases are not strings.", async () => {
      expect.assertions(2);
      await MockExtension.withConfiguredAccount();
      const controller = new UpdatePrivateKeyController(null, null, defaultApiClientOptions(), account);

      const notStringPassphrase = {};
      const stringPassphrase = "stringPassphrase";
      const expectedError = new Error("The old and new passphrase have to be string");
      try {
        await controller.exec(notStringPassphrase, stringPassphrase);
      } catch (e) {
        expect(e).toStrictEqual(expectedError);
      }

      try {
        await controller.exec(stringPassphrase, notStringPassphrase);
      } catch (e) {
        expect(e).toStrictEqual(expectedError);
      }
    });

    it("Should update the local SSO kit if one already exists.", async () => {
      expect.assertions(2);
      const data = await generateSsoKitServerData();
      const dto = { data };

      const newPassphrase = "newPassphrase";
      const ssoKit = await clientSsoKit();
      const newSsoKitId = uuidv4();
      const newSsoKit = new SsoKitClientPartEntity(await clientSsoKit({ id: newSsoKitId }));
      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      await MockExtension.withConfiguredAccount();
      SsoDataStorage.setMockedData(ssoKit);

      expect.assertions(3);

      mockOrganisationSettingCall(true);
      fetch.doMockOnceIf(new RegExp(`/sso/keys/${ssoKit.id}.json`), () => mockApiResponse({}));
      fetch.doMockOnceIf(new RegExp("/sso/keys.json"), () => mockApiResponse({ id: newSsoKitId, data: data }));

      jest.spyOn(GenerateSsoKitService, "generateSsoKits").mockImplementation((passphrase, providerId) => {
        expect(passphrase).toBe(newPassphrase);
        expect(providerId).toBe(ssoKit.provider);

        return {
          serverPart: new SsoKitServerPartEntity(dto),
          clientPart: newSsoKit,
        };
      });

      SsoDataStorage.save.mockImplementation((kit) => {
        expect(kit).toBe(newSsoKit);
      });

      mockedSaveFile.mockImplementation(async () => {});

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      const oldPassphrase = pgpKeys.ada.passphrase;
      await controller.exec(oldPassphrase, newPassphrase);
    });

    it("Should not create a local SSO kit if none exists.", async () => {
      expect.assertions(2);
      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      await MockExtension.withConfiguredAccount();
      SsoDataStorage.setMockedData(null);

      expect.assertions(2);
      mockOrganisationSettingCall(true);

      const shouldNotHaveBeenCalledError = new Error("This API request should not have been made");
      fetch.doMockOnceIf(/\/sso\/keys\/[a-fA-F0-9-]+\.json/, () => {
        throw shouldNotHaveBeenCalledError;
      });
      fetch.doMockOnceIf(/\/sso\/keys\.json/, () => {
        throw shouldNotHaveBeenCalledError;
      });

      jest.spyOn(GenerateSsoKitService, "generateSsoKits");

      mockedSaveFile.mockImplementation(() => {});

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      await controller.exec(pgpKeys.ada.passphrase, "newPassphrase");

      expect(GenerateSsoKitService.generateSsoKits).not.toHaveBeenCalled();
      expect(SsoDataStorage.save).not.toHaveBeenCalled();
    });

    it("Should not update the passsphrase if the kit can't be send to the server.", async () => {
      mockOrganisationSettingCall(true);
      const data = await generateSsoKitServerData();
      const dto = { data };
      const newPassphrase = "newPassphrase";
      const ssoKit = await clientSsoKit();
      const newSsoKitId = uuidv4();
      const newSsoKit = new SsoKitClientPartEntity(await clientSsoKit({ id: newSsoKitId }));
      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      await MockExtension.withConfiguredAccount();
      SsoDataStorage.setMockedData(ssoKit);

      expect.assertions(3);
      fetch.doMockOnceIf(new RegExp(`/sso/keys/${ssoKit.id}.json`), () => mockApiResponse({}));

      const expectedError = new Error("Something went wrong");
      fetch.doMockOnceIf(new RegExp("/sso/keys.json"), () => {
        throw expectedError;
      });

      jest.spyOn(GenerateSsoKitService, "generateSsoKits").mockImplementation(() => ({
        serverPart: new SsoKitServerPartEntity(dto),
        clientPart: newSsoKit,
      }));
      jest.spyOn(PassphraseStorageService, "flushPassphrase");

      mockedSaveFile.mockImplementation(async () => {});

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      const oldPassphrase = pgpKeys.ada.passphrase;
      try {
        await controller.exec(oldPassphrase, newPassphrase);
      } catch {
        // Expected to throw, error is intentionally ignored
      }

      expect(SsoDataStorage.save).not.toHaveBeenCalled();
      expect(PassphraseStorageService.flushPassphrase).not.toHaveBeenCalled();
      expect(mockedSaveFile).not.toHaveBeenCalled();
    });

    it("Should ignore the sso kit deletion on server side if it gets a 404.", async () => {
      const data = await generateSsoKitServerData();
      const dto = { data };
      const newPassphrase = "newPassphrase";
      const ssoKit = await clientSsoKit();
      const newSsoKitId = uuidv4();
      const newSsoKit = new SsoKitClientPartEntity(await clientSsoKit({ id: newSsoKitId }));
      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      await MockExtension.withConfiguredAccount();
      SsoDataStorage.setMockedData(ssoKit);

      expect.assertions(1);

      mockOrganisationSettingCall(true);
      fetch.doMockOnceIf(new RegExp(`/sso/keys/${ssoKit.id}.json`), () => mockApiResponseError(404));
      fetch.doMockOnceIf(new RegExp("/sso/keys.json"), () => mockApiResponse({ id: newSsoKitId, data: data }));

      jest.spyOn(GenerateSsoKitService, "generateSsoKits").mockImplementation(() => ({
        serverPart: new SsoKitServerPartEntity(dto),
        clientPart: newSsoKit,
      }));

      SsoDataStorage.save.mockImplementation((kit) => {
        expect(kit).toBe(newSsoKit);
      });

      mockedSaveFile.mockImplementation(async () => {});

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      const oldPassphrase = pgpKeys.ada.passphrase;
      await controller.exec(oldPassphrase, newPassphrase);
    });

    it("Should not generate another SSO kit if the passphrase can't be rotated.", async () => {
      const newPassphrase = "newPassphrase";
      const ssoKit = await clientSsoKit();
      const newSsoKitId = uuidv4();
      const newSsoKit = new SsoKitClientPartEntity(await clientSsoKit({ id: newSsoKitId }));
      const worker = {
        tab: {
          id: uuidv4(),
        },
      };

      await MockExtension.withConfiguredAccount();
      SsoDataStorage.setMockedData(ssoKit);

      expect.assertions(4);

      mockOrganisationSettingCall(true);

      const shouldNotHaveBeenCalledError = new Error("This API request should not have been made");
      fetch.doMockOnceIf(/\/sso\/keys\/[a-fA-F0-9-]+\.json/, () => {
        throw shouldNotHaveBeenCalledError;
      });
      fetch.doMockOnceIf(/\/sso\/keys\.json/, () => {
        throw shouldNotHaveBeenCalledError;
      });

      jest.spyOn(GenerateSsoKitService, "generateSsoKits");

      SsoDataStorage.save.mockImplementation((kit) => {
        expect(kit).toBe(newSsoKit);
      });

      mockedSaveFile.mockImplementation(async () => {});

      const controller = new UpdatePrivateKeyController(worker, null, defaultApiClientOptions(), account);
      try {
        await controller.exec("wrong passphrase", newPassphrase);
      } catch (e) {
        expect(e).toBeInstanceOf(InvalidMasterPasswordError);
      }

      expect(GenerateSsoKitService.generateSsoKits).not.toHaveBeenCalled();
      expect(SsoDataStorage.save).not.toHaveBeenCalled();
      expect(mockedSaveFile).not.toHaveBeenCalled();
    });
  });
});
