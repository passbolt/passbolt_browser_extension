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
import { createPublicKey, verify } from "crypto";
import EcdsaSignatureFormat from "./ecdsaSignatureFormat";
import Uint8ArrayConvert from "./uint8ArrayConvert";

describe("EcdsaSignatureFormat", () => {
  describe("EcdsaSignatureFormat::rawToDer", () => {
    it("should encode r and s as DER integers in a sequence", () => {
      expect.assertions(1);
      const signature = Uint8ArrayConvert.fromHex(`${"11".repeat(32)}${"22".repeat(32)}`);
      expect(Uint8ArrayConvert.toHex(EcdsaSignatureFormat.rawToDer(signature))).toStrictEqual(
        `30440220${"11".repeat(32)}0220${"22".repeat(32)}`,
      );
    });

    it("should prefix an integer whose first byte has the high bit set with 0x00", () => {
      expect.assertions(1);
      const signature = Uint8ArrayConvert.fromHex(`${"80".repeat(32)}${"FF".repeat(32)}`);
      expect(Uint8ArrayConvert.toHex(EcdsaSignatureFormat.rawToDer(signature))).toStrictEqual(
        `3046022100${"80".repeat(32)}022100${"FF".repeat(32)}`,
      );
    });

    it("should strip the leading zeros of an integer, keeping the 0x00 a high first byte needs", () => {
      expect.assertions(1);
      const signature = Uint8ArrayConvert.fromHex(`0000${"7F".repeat(30)}00${"80".repeat(31)}`);
      expect(Uint8ArrayConvert.toHex(EcdsaSignatureFormat.rawToDer(signature))).toStrictEqual(
        `3042021E${"7F".repeat(30)}022000${"80".repeat(31)}`,
      );
    });

    it("should keep one byte for an integer of value zero", () => {
      expect.assertions(1);
      const signature = Uint8ArrayConvert.fromHex(`${"00".repeat(32)}${"01".repeat(32)}`);
      expect(Uint8ArrayConvert.toHex(EcdsaSignatureFormat.rawToDer(signature))).toStrictEqual(
        `30250201000220${"01".repeat(32)}`,
      );
    });

    it("should give a signature an independent DER verifier accepts", async () => {
      expect.assertions(1);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
      const data = new TextEncoder().encode("passbolt");
      const signature = new Uint8Array(
        await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, data),
      );
      const publicKey = createPublicKey({
        key: await crypto.subtle.exportKey("jwk", keyPair.publicKey),
        format: "jwk",
      });

      const der = EcdsaSignatureFormat.rawToDer(signature);

      expect(verify("sha256", data, { key: publicKey, dsaEncoding: "der" }, der)).toStrictEqual(true);
    });
  });
});
