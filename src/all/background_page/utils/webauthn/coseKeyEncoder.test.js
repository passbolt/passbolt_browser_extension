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
import CoseKeyEncoder from "./coseKeyEncoder";
import { ES256_KEY_ALGORITHM } from "../../service/crypto/generatePasskeyKeyPairService";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import Uint8ArrayConvert from "../format/uint8ArrayConvert";

describe("CoseKeyEncoder", () => {
  describe("CoseKeyEncoder::encodeEs256PublicKey", () => {
    it("should encode the public key in the 77 bytes ES256 layout of WebAuthn 6.5.1.1", async () => {
      expect.assertions(2);
      const { publicKey } = await crypto.subtle.generateKey(ES256_KEY_ALGORITHM, true, ["sign"]);
      const { x, y } = await crypto.subtle.exportKey("jwk", publicKey);
      const rawPublicKey = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));

      const coseKey = CoseKeyEncoder.encodeEs256PublicKey(rawPublicKey);

      expect(coseKey).toHaveLength(77);
      // {1: 2, 3: -7, -1: 1, -2: x, -3: y}
      expect(Uint8ArrayConvert.toHex(coseKey)).toStrictEqual(
        `A5010203262001215820${Uint8ArrayConvert.toHex(Base64UrlConvert.fromBase64Url(x))}2258` +
          `20${Uint8ArrayConvert.toHex(Base64UrlConvert.fromBase64Url(y))}`,
      );
    });

    it("should encode the credential public key of the WebAuthn 16.2 test vector byte for byte", async () => {
      expect.assertions(1);
      // The PKCS #8 wrapping of the vector's credential_private_key, without the public key: WebCrypto derives it.
      const pkcs8 = Uint8ArrayConvert.fromHex(
        "308141020100301306072A8648CE3D020106082A8648CE3D030107042730250201010420" +
          "6E68E7A58484A3264F66B77F5D6DC5BC36A47085B615C9727AB334E8C369C2EE",
      );
      const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, ES256_KEY_ALGORITHM, true, ["sign"]);
      const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", privateKey);
      const publicKey = await crypto.subtle.importKey("jwk", { kty, crv, x, y }, ES256_KEY_ALGORITHM, true, ["verify"]);
      const rawPublicKey = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));

      const coseKey = CoseKeyEncoder.encodeEs256PublicKey(rawPublicKey);

      // The credentialPublicKey within the vector's attestationObject.
      expect(Uint8ArrayConvert.toHex(coseKey)).toStrictEqual(
        "A5010203262001215820AFEFA16F97CA9B2D23EB86CCB64098D20DB90856062EB249C33A9B672F26DF61" +
          "225820930A56B87A2FCA66334B03458ABF879717C12CC68ED73290AF2E2664796B9220",
      );
    });
  });
});
