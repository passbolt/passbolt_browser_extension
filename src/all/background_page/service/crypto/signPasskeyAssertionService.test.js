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
import { createHash, createPublicKey, verify } from "crypto";
import SignPasskeyAssertionService from "./signPasskeyAssertionService";

describe("SignPasskeyAssertionService", () => {
  describe("::sign", () => {
    it("should sign the authenticator data and the hash of the client data, in DER", async () => {
      expect.assertions(1);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
      const authenticatorData = new Uint8Array([1, 2, 3]);
      const clientDataJson = new TextEncoder().encode('{"type":"webauthn.get"}');

      const signature = await SignPasskeyAssertionService.sign(keyPair.privateKey, authenticatorData, clientDataJson);

      const publicKey = createPublicKey({
        key: await crypto.subtle.exportKey("jwk", keyPair.publicKey),
        format: "jwk",
      });
      const signedData = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJson).digest()]);
      expect(verify("sha256", signedData, { key: publicKey, dsaEncoding: "der" }, signature)).toStrictEqual(true);
    });
  });
});
