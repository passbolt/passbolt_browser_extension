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
import GeneratePasskeyKeyPairService, { ES256_KEY_ALGORITHM } from "./generatePasskeyKeyPairService";

describe("GeneratePasskeyKeyPairService", () => {
  describe("::generate", () => {
    it("should generate an ES256 key pair, exported as PKCS#8, SubjectPublicKeyInfo and uncompressed point", async () => {
      expect.assertions(5);
      const { privateKey, publicKey, rawPublicKey } = await GeneratePasskeyKeyPairService.generate();
      await expect(crypto.subtle.importKey("pkcs8", privateKey, ES256_KEY_ALGORITHM, false, ["sign"])).resolves.toEqual(
        expect.objectContaining({ algorithm: ES256_KEY_ALGORITHM }),
      );
      // PKCS#8 with the public key, as WebCrypto exports a P-256 key.
      expect(privateKey).toHaveLength(138);
      expect(publicKey).toHaveLength(91);
      // The point ends the SubjectPublicKeyInfo: 0x04, then x and y.
      expect(rawPublicKey[0]).toBe(0x04);
      expect(rawPublicKey).toStrictEqual(publicKey.slice(26));
    });

    it("should generate another key pair each time", async () => {
      expect.assertions(1);
      const first = await GeneratePasskeyKeyPairService.generate();
      const second = await GeneratePasskeyKeyPairService.generate();
      expect(second.publicKey).not.toStrictEqual(first.publicKey);
    });
  });
});
