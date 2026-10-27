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
import { createHash, createHmac } from "crypto";
import PasskeyPrfService from "./passkeyPrfService";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";

const SECRET = Uint8Array.from({ length: 32 }, (_, index) => index);
const CREDENTIAL_ID = Uint8Array.of(1, 2, 3, 4);
const OTHER_CREDENTIAL_ID = Uint8Array.of(5, 6, 7, 8);

/**
 * The PRF output WebAuthn defines, computed with Node's crypto: HMAC-SHA-256(secret, SHA-256("WebAuthn PRF" || 0x00 ||
 * input)).
 * @param {string} input The input in base64url.
 * @returns {string} The output in base64url.
 */
const expectedPrfOutput = (input) => {
  const salt = createHash("sha256")
    .update(Buffer.concat([Buffer.from("WebAuthn PRF"), Buffer.of(0), Buffer.from(input, "base64url")]))
    .digest();
  return createHmac("sha256", Buffer.from(SECRET)).update(salt).digest("base64url");
};

describe("PasskeyPrfService", () => {
  describe("PasskeyPrfService::assertCreateInputs", () => {
    it.each([
      ["no prf input", undefined],
      ["an eval input", { eval: { first: { $bytes: "AQ" } } }],
    ])("should accept %s", (_, prf) => {
      expect.assertions(1);
      expect(() => PasskeyPrfService.assertCreateInputs(prf)).not.toThrow();
    });

    it("should step aside from an evalByCredential input, even empty", () => {
      expect.assertions(1);
      expect(() => PasskeyPrfService.assertCreateInputs({ evalByCredential: {} })).toThrow(PasskeyStepAsideError);
    });
  });

  describe("PasskeyPrfService::assertGetInputs", () => {
    it.each([
      ["no prf input", undefined, []],
      ["an empty evalByCredential input", { evalByCredential: {} }, []],
      [
        "an evalByCredential input keyed by allowed credential ids",
        { evalByCredential: { AQIDBA: {} } },
        [CREDENTIAL_ID],
      ],
    ])("should accept %s", (_, prf, allowCredentialIds) => {
      expect.assertions(1);
      expect(() => PasskeyPrfService.assertGetInputs(prf, allowCredentialIds)).not.toThrow();
    });

    it.each([
      ["without allowCredentials", { AQIDBA: {} }, []],
      ["with an empty key", { "": {} }, [CREDENTIAL_ID]],
      ["with a key that is not base64url", { "AQID+A": {} }, [CREDENTIAL_ID]],
      ["with a key that is not an allowed credential id", { BQYHCA: {} }, [CREDENTIAL_ID]],
    ])("should step aside from an evalByCredential input %s", (_, evalByCredential, allowCredentialIds) => {
      expect.assertions(1);
      expect(() => PasskeyPrfService.assertGetInputs({ evalByCredential }, allowCredentialIds)).toThrow(
        PasskeyStepAsideError,
      );
    });
  });

  describe("PasskeyPrfService::importSecret", () => {
    it("should import the secret as a non-extractable HMAC key", async () => {
      expect.assertions(2);
      const key = await PasskeyPrfService.importSecret(SECRET);
      expect(key.extractable).toStrictEqual(false);
      expect(key.algorithm).toStrictEqual({ name: "HMAC", hash: { name: "SHA-256" }, length: 256 });
    });
  });

  describe("PasskeyPrfService::evaluateOnCreate", () => {
    it("should only tell the prf is enabled when the page gave no eval input", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      await expect(PasskeyPrfService.evaluateOnCreate({}, key)).resolves.toStrictEqual({ enabled: true });
    });

    it("should evaluate the eval inputs", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      const prf = { eval: { first: { $bytes: "Zmlyc3Q" }, second: { $bytes: "c2Vjb25k" } } };
      await expect(PasskeyPrfService.evaluateOnCreate(prf, key)).resolves.toStrictEqual({
        enabled: true,
        results: { first: expectedPrfOutput("Zmlyc3Q"), second: expectedPrfOutput("c2Vjb25k") },
      });
    });
  });

  describe("PasskeyPrfService::evaluateOnGet", () => {
    it("should evaluate both eval inputs, as a key rotation asks", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      const prf = { eval: { first: { $bytes: "bm90ZXMtdjE" }, second: { $bytes: "bm90ZXMtdjI" } } };
      await expect(PasskeyPrfService.evaluateOnGet(prf, CREDENTIAL_ID, key)).resolves.toStrictEqual({
        results: { first: expectedPrfOutput("bm90ZXMtdjE"), second: expectedPrfOutput("bm90ZXMtdjI") },
      });
    });

    it("should evaluate the evalByCredential inputs of the credential rather than the eval inputs", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      const prf = {
        eval: { first: { $bytes: "ZXZhbA" } },
        evalByCredential: { BQYHCA: { first: { $bytes: "b3RoZXI" } }, AQIDBA: { first: { $bytes: "Zmlyc3Q" } } },
      };
      await expect(PasskeyPrfService.evaluateOnGet(prf, CREDENTIAL_ID, key)).resolves.toStrictEqual({
        results: { first: expectedPrfOutput("Zmlyc3Q") },
      });
    });

    it("should evaluate the eval inputs when evalByCredential has no entry for the credential", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      const prf = { eval: { first: { $bytes: "ZXZhbA" } }, evalByCredential: { AQIDBA: { first: { $bytes: "AQ" } } } };
      await expect(PasskeyPrfService.evaluateOnGet(prf, OTHER_CREDENTIAL_ID, key)).resolves.toStrictEqual({
        results: { first: expectedPrfOutput("ZXZhbA") },
      });
    });

    it("should return no results when there is nothing to evaluate for the credential", async () => {
      expect.assertions(1);
      const key = await PasskeyPrfService.importSecret(SECRET);
      const prf = { evalByCredential: { AQIDBA: { first: { $bytes: "AQ" } } } };
      await expect(PasskeyPrfService.evaluateOnGet(prf, OTHER_CREDENTIAL_ID, key)).resolves.toStrictEqual({});
    });
  });
});
