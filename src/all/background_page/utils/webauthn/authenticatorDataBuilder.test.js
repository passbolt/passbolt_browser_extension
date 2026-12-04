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
import AuthenticatorDataBuilder from "./authenticatorDataBuilder";
import Uint8ArrayConvert from "../format/uint8ArrayConvert";

// SHA-256("example.com")
const EXAMPLE_COM_RP_ID_HASH = "A379A6F6EEAFB9A55E378C118034E2751E682FAB9F2D30AB13D2125586CE1947";

describe("AuthenticatorDataBuilder", () => {
  describe("AuthenticatorDataBuilder::build", () => {
    it("should build the rp id hash, user present, backup eligible and backed up flags, and a zero counter", async () => {
      expect.assertions(1);
      const authenticatorData = await AuthenticatorDataBuilder.build({ rpId: "example.com", userVerified: false });
      expect(Uint8ArrayConvert.toHex(authenticatorData)).toStrictEqual(`${EXAMPLE_COM_RP_ID_HASH}1900000000`);
    });

    it("should set the user verified flag when the user was verified", async () => {
      expect.assertions(1);
      const authenticatorData = await AuthenticatorDataBuilder.build({ rpId: "example.com", userVerified: true });
      expect(Uint8ArrayConvert.toHex(authenticatorData)).toStrictEqual(`${EXAMPLE_COM_RP_ID_HASH}1D00000000`);
    });

    it("should append the attested credential data with the passbolt AAGUID and set its flag", async () => {
      expect.assertions(1);
      const credentialId = Uint8Array.from({ length: 16 }, (_, index) => index);
      const cosePublicKey = Uint8Array.of(0xa5, 0x01, 0x02);

      const authenticatorData = await AuthenticatorDataBuilder.build({
        rpId: "example.com",
        userVerified: false,
        attestedCredential: { credentialId, cosePublicKey },
      });

      expect(Uint8ArrayConvert.toHex(authenticatorData)).toStrictEqual(
        `${EXAMPLE_COM_RP_ID_HASH}5900000000` +
          "CFAAB5F6FC834D1CA1DA007C1C9F2C27" +
          "0010" +
          "000102030405060708090A0B0C0D0E0F" +
          "A50102",
      );
    });
  });
});
