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
    it("should generate an ES256 key pair, exported as PKCS#8 and SubjectPublicKeyInfo", async () => {
      expect.assertions(4);
      const { keyPair, privateKey, publicKey } = await GeneratePasskeyKeyPairService.generate();
      expect(keyPair.privateKey.algorithm).toEqual(ES256_KEY_ALGORITHM);
      expect(keyPair.privateKey.usages).toStrictEqual(["sign"]);
      // PKCS#8 with the public key, as WebCrypto exports a P-256 key.
      expect(privateKey).toHaveLength(138);
      expect(publicKey).toHaveLength(91);
    });

    it("should generate another key pair each time", async () => {
      expect.assertions(1);
      const first = await GeneratePasskeyKeyPairService.generate();
      const second = await GeneratePasskeyKeyPairService.generate();
      expect(second.publicKey).not.toStrictEqual(first.publicKey);
    });
  });
});
