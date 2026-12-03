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
 * @since         5.13.0
 */

import OPFSJSONStore from "./OPFSJsonStore";
import { OpenpgpAssertion } from "../../utils/openpgp/openpgpAssertions";
import { pgpKeys } from "passbolt-styleguide/test/fixture/pgpKeys/keys";
import VerifyMessageService from "../crypto/verifyMessageSign";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("OPFSJSONStore", () => {
  describe("::deleteKey", () => {
    it("Store and delete data.", async () => {
      expect.assertions(2);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      await opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminDecryptedKey]);

      const result = await opfsJsonStore.get("opfs-json-test");

      expect(result).toStrictEqual(dummyData);

      await opfsJsonStore.delete("opfs-json-test");

      const emptyResult = await opfsJsonStore.get("opfs-json-test");
      expect(emptyResult).toStrictEqual(undefined);
    });

    it("Delete a key when the file does not exist.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      await opfsJsonStore.destroy();

      await opfsJsonStore.delete("opfs-json-test");

      const emptyResult = await opfsJsonStore.get("opfs-json-test");
      expect(emptyResult).toStrictEqual(undefined);
    });
  });

  describe("::signAndSet", () => {
    it("Store data with detach signature.", async () => {
      expect.assertions(3);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      await opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminDecryptedKey]);

      const result = await opfsJsonStore._readText(opfsJsonStore.filename);
      const resultMessage = await OpenpgpAssertion.createMessageOrFail(result);

      const metadata = JSON.parse(await opfsJsonStore._readText(opfsJsonStore.metadataFilename));
      const signature = await OpenpgpAssertion.readSignatureOrFail(metadata.signature);

      const adminPublicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.public);

      const dataNotVerified = await opfsJsonStore.get("opfs-json-test");
      expect(dataNotVerified).toStrictEqual(dummyData);

      const resultSignature = await VerifyMessageService.verifyDetachedSignatureMessage(resultMessage, signature, [
        adminPublicKey,
      ]);

      expect(resultSignature).toStrictEqual(result);

      await opfsJsonStore.destroy();

      const emptyResult = await opfsJsonStore.get("opfs-json-test");
      expect(emptyResult).toStrictEqual(undefined);
    });

    it("Store data when the file does not exist.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      await opfsJsonStore.destroy();
      const dummyData = {
        test: "This is a test",
      };
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      await opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminDecryptedKey]);

      const result = await opfsJsonStore.get("opfs-json-test");
      expect(result).toStrictEqual(dummyData);
    });

    it("Throw an error if the key is not a string.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };

      expect(opfsJsonStore.signAndSet({ test: "should be updated" }, dummyData, [])).rejects.toThrow(
        "The given parameter is not a valid string",
      );
    });

    it("Throw an error if the signing keys is not an array of decrypted private key.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };
      const adminEncryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private);

      expect(opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminEncryptedKey])).rejects.toThrow(
        "The private key should be decrypted.",
      );
    });
  });

  describe("::getAndVerify", () => {
    it("Get data and verify signature.", async () => {
      expect.assertions(2);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      await opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminDecryptedKey]);

      const adminPublicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.public);
      const dataVerified = await opfsJsonStore.getAndVerify("opfs-json-test", [adminPublicKey]);
      expect(dataVerified).toStrictEqual(dummyData);

      await opfsJsonStore.destroy();

      const emptyResult = await opfsJsonStore.get("opfs-json-test");
      expect(emptyResult).toStrictEqual(undefined);
    });

    it("Return undefined if the file does not exist.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      await opfsJsonStore.destroy();

      const adminPublicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.public);
      const result = await opfsJsonStore.getAndVerify("opfs-json-test", [adminPublicKey]);
      expect(result).toStrictEqual(undefined);
    });

    it("Return undefined if the file is empty.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      await opfsJsonStore._writeText(opfsJsonStore.filename, "");

      const adminPublicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.public);
      const result = await opfsJsonStore.getAndVerify("opfs-json-test", [adminPublicKey]);
      expect(result).toStrictEqual(undefined);
    });

    it("Throw an error if the key is not a string.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");

      expect(opfsJsonStore.getAndVerify({ test: "should be updated" }, null)).rejects.toThrow(
        "The given parameter is not a valid string",
      );
    });

    it("Throw an error if the signing keys is not an array.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");

      expect(opfsJsonStore.getAndVerify("opfs-json-test", null)).rejects.toThrow(
        "The keys should be an array of valid openpgp public keys.",
      );
    });

    it("Throw an error if the signing keys is not an array of public keys.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      expect(opfsJsonStore.getAndVerify("opfs-json-test", [adminDecryptedKey])).rejects.toThrow(
        "The key should be a valid openpgp public key.",
      );
    });

    it("log an error if the signature is invalid and get unverified data.", async () => {
      expect.assertions(1);
      const opfsJsonStore = new OPFSJSONStore("test.json");
      const dummyData = {
        test: "This is a test",
      };
      const adminDecryptedKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.admin.private_decrypted);

      await opfsJsonStore.signAndSet("opfs-json-test", dummyData, [adminDecryptedKey]);

      const adaPublicKey = await OpenpgpAssertion.readKeyOrFail(pgpKeys.ada.public);
      const resultUnverified = await opfsJsonStore.getAndVerify("opfs-json-test", [adaPublicKey]);
      expect(resultUnverified).toStrictEqual(dummyData);
    });
  });
});
