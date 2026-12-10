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
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import { sha512 } from "passbolt-styleguide/src/react-extension/lib/Crypto/sha512";
import PasswordDraftsService, { PASSWORD_DRAFTS_MAX_COUNT } from "./passwordDraftsService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import DecryptPrivateKeyService from "../crypto/decryptPrivateKeyService";
import PasswordDraftsSessionStorageService from "../sessionStorage/passwordDraftsSessionStorageService";
import PasswordDraftsCollection from "../../model/entity/passwordDraft/passwordDraftsCollection";
import { defaultPasswordDraftDto } from "../../model/entity/passwordDraft/passwordDraftEntity.test.data";
import EncryptMessageService from "../crypto/encryptMessageService";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import toolbarService from "../toolbar/toolbarService";

const tab = { id: 42, url: "https://signup.example.com/register?token=secret#step", title: "Register" };

describe("PasswordDraftsService", () => {
  let service;

  beforeEach(async () => {
    await browser.storage.session.clear();
    service = new PasswordDraftsService(new AccountEntity(defaultAccountDto()));
    jest
      .spyOn(DecryptPrivateKeyService, "decryptArmoredKey")
      .mockImplementation(() => OpenpgpAssertion.readKeyOrFail(pgpKeys.ada.private_decrypted));
    jest.spyOn(toolbarService, "refreshIndicator").mockResolvedValue();
  });

  describe("PasswordDraftsService::create", () => {
    it("stores the draft encrypted, without the url query and fragment", async () => {
      expect.assertions(6);
      await service.create(tab, "generated-password");

      const [passwordDraft] = await service.findAll();
      expect(passwordDraft.name).toEqual("Register");
      expect(passwordDraft.uri).toEqual("https://signup.example.com/register");
      expect(passwordDraft.username).toEqual("");
      expect(passwordDraft.armoredPassword).not.toContain("generated-password");
      expect(passwordDraft.passwordDigest).toEqual(await sha512("generated-password"));
      expect(DecryptPrivateKeyService.decryptArmoredKey).not.toHaveBeenCalled();
    });

    it("signs the draft when the passphrase is given", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password", "ada@passbolt.com");
      expect(DecryptPrivateKeyService.decryptArmoredKey).toHaveBeenCalledWith(pgpKeys.ada.private, "ada@passbolt.com");
    });

    it("replaces the draft of the same page", async () => {
      expect.assertions(2);
      await service.create(tab, "generated-password");
      await service.create(tab, "other-password");

      const passwordDrafts = await service.findAll();
      expect(passwordDrafts).toHaveLength(1);
      expect(passwordDrafts[0].passwordDigest).toEqual(await sha512("other-password"));
    });

    it("removes the oldest drafts above the limit", async () => {
      expect.assertions(3);
      for (let i = 0; i <= PASSWORD_DRAFTS_MAX_COUNT; i++) {
        await service.create({ ...tab, url: `https://example${i}.com/` }, "generated-password");
      }

      const passwordDrafts = await service.findAll();
      expect(passwordDrafts).toHaveLength(PASSWORD_DRAFTS_MAX_COUNT);
      expect(passwordDrafts[0].uri).toEqual(`https://example${PASSWORD_DRAFTS_MAX_COUNT}.com/`);
      expect(passwordDrafts.some((passwordDraft) => passwordDraft.uri === "https://example0.com/")).toBe(false);
    });

    it("keeps all the drafts on concurrent creations", async () => {
      expect.assertions(1);
      await Promise.all(
        [1, 2, 3].map((i) => service.create({ ...tab, url: `https://example${i}.com/` }, "generated-password")),
      );
      expect(await service.findAll()).toHaveLength(3);
    });

    it("does not store a draft for an invalid url", async () => {
      expect.assertions(2);
      await expect(service.create({ ...tab, url: "not an url" }, "generated-password")).rejects.toThrow();
      expect(await service.findAll()).toHaveLength(0);
    });
  });

  describe("PasswordDraftsService::updateWithSubmittedCredentials", () => {
    let passwordDraftId;

    beforeEach(async () => {
      await service.create(tab, "generated-password");
      [{ id: passwordDraftId }] = await service.findAll();
    });

    it("only sets the username when the submitted password is the generated one", async () => {
      expect.assertions(3);
      const [passwordDraftBefore] = await service.findAll();

      const result = await service.updateWithSubmittedCredentials({
        username: "ada@passbolt.com",
        password: "generated-password",
        url: "https://signup.example.com/register",
      });

      const [passwordDraft] = await service.findAll();
      expect(result).toEqual(passwordDraftId);
      expect(passwordDraft.username).toEqual("ada@passbolt.com");
      expect(passwordDraft.armoredPassword).toEqual(passwordDraftBefore.armoredPassword);
    });

    it("replaces the password when the user changed it before submitting", async () => {
      expect.assertions(3);
      const result = await service.updateWithSubmittedCredentials({
        username: "ada@passbolt.com",
        password: "changed-password",
        url: "https://signup.example.com/register",
      });

      const saved = await service.getForSave(passwordDraftId, "ada@passbolt.com");
      expect(result).toEqual(passwordDraftId);
      expect(saved.username).toEqual("ada@passbolt.com");
      expect(saved.password).toEqual("changed-password");
    });

    it("does not change the drafts when no draft matches the submitted page", async () => {
      expect.assertions(2);
      const result = await service.updateWithSubmittedCredentials({
        username: "ada@passbolt.com",
        password: "generated-password",
        url: "https://attacker.com/",
      });

      const [passwordDraft] = await service.findAll();
      expect(result).toBeNull();
      expect(passwordDraft.username).toEqual("");
    });
  });

  describe("PasswordDraftsService::findAllByUrl", () => {
    beforeEach(async () => {
      await service.create(tab, "generated-password");
    });

    it.each(["https://signup.example.com/welcome", "https://eu.signup.example.com/"])(
      "returns the draft on a page it would be suggested on: %s",
      async (url) => {
        expect.assertions(1);
        expect(await service.findAllByUrl(url)).toHaveLength(1);
      },
    );

    it.each([
      "https://example.com/",
      "http://signup.example.com/",
      "https://signup.example.com.attacker.com/",
      undefined,
    ])("does not return the draft on another page: %s", async (url) => {
      expect.assertions(1);
      expect(await service.findAllByUrl(url)).toHaveLength(0);
    });
  });

  describe("PasswordDraftsService::getForSave", () => {
    it("decrypts an unsigned draft", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password");
      const [{ id }] = await service.findAll();

      expect(await service.getForSave(id, "ada@passbolt.com")).toEqual({
        name: "Register",
        uri: "https://signup.example.com/register",
        username: "",
        password: "generated-password",
      });
    });

    it("decrypts a signed draft", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password", "ada@passbolt.com");
      const [{ id }] = await service.findAll();

      const saved = await service.getForSave(id, "ada@passbolt.com");
      expect(saved.password).toEqual("generated-password");
    });

    it("refuses a draft signed by another key", async () => {
      expect.assertions(1);
      const publicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.ada.public);
      const bettyPrivateKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.betty.private_decrypted);
      const armoredPassword = await EncryptMessageService.encrypt("planted-password", publicKey, [bettyPrivateKey]);
      const passwordDraftDto = defaultPasswordDraftDto({ armored_password: armoredPassword });
      await new PasswordDraftsSessionStorageService(new AccountEntity(defaultAccountDto())).set(
        new PasswordDraftsCollection([passwordDraftDto]),
      );

      await expect(service.getForSave(passwordDraftDto.id, "ada@passbolt.com")).rejects.toThrow();
    });

    it("returns null when the draft does not exist", async () => {
      expect.assertions(1);
      expect(await service.getForSave("6f2a2a3e-6f6b-4c5c-9f40-2e3e1e1c0d0a", "ada@passbolt.com")).toBeNull();
    });
  });

  describe("PasswordDraftsService::remove", () => {
    it("removes the draft and keeps the others", async () => {
      expect.assertions(2);
      await service.create({ ...tab, url: "https://first.com/" }, "generated-password");
      await service.create({ ...tab, url: "https://second.com/" }, "generated-password");
      const [second, first] = await service.findAll();

      await service.remove(second.id);

      const passwordDrafts = await service.findAll();
      expect(passwordDrafts).toHaveLength(1);
      expect(passwordDrafts[0].id).toEqual(first.id);
    });

    it("does not fail when the draft does not exist", async () => {
      expect.assertions(1);
      await expect(service.remove("6f2a2a3e-6f6b-4c5c-9f40-2e3e1e1c0d0a")).resolves.not.toThrow();
    });
  });

  describe("PasswordDraftsService::refreshIndicator", () => {
    beforeEach(() => {
      toolbarService.refreshIndicator.mockClear();
    });

    it("refreshes the toolbar indicator when a draft is created", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password");
      expect(toolbarService.refreshIndicator).toHaveBeenCalledTimes(1);
    });

    it("refreshes the toolbar indicator when a draft is completed", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password");
      await service.updateWithSubmittedCredentials({
        username: "ada@passbolt.com",
        password: "generated-password",
        url: "https://signup.example.com/register",
      });
      expect(toolbarService.refreshIndicator).toHaveBeenCalledTimes(2);
    });

    it("refreshes the toolbar indicator when a draft is removed", async () => {
      expect.assertions(1);
      await service.create(tab, "generated-password");
      const [{ id }] = await service.findAll();
      await service.remove(id);
      expect(toolbarService.refreshIndicator).toHaveBeenCalledTimes(2);
    });

    it("should create the draft even when the toolbar indicator cannot be refreshed", async () => {
      expect.assertions(2);
      const error = new Error("Unable to refresh the indicator.");
      jest.spyOn(toolbarService, "refreshIndicator").mockRejectedValue(error);
      jest.spyOn(console, "error").mockImplementation(() => {});

      await service.create(tab, "generated-password");
      await new Promise(process.nextTick);

      expect(await service.findAll()).toHaveLength(1);
      expect(console.error).toHaveBeenCalledWith(error);
    });
  });
});
