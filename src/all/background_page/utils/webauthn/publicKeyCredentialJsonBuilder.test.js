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
import PublicKeyCredentialJsonBuilder from "./publicKeyCredentialJsonBuilder";

describe("PublicKeyCredentialJsonBuilder", () => {
  describe("::buildRegistrationResponse", () => {
    it("should build the RegistrationResponseJSON of a passbolt credential", () => {
      expect.assertions(1);
      const credential = {
        credentialId: Uint8Array.of(1, 2, 3, 4),
        authenticatorData: Uint8Array.of(5),
        publicKey: Uint8Array.of(6),
        attestationObject: Uint8Array.of(7),
      };
      const response = PublicKeyCredentialJsonBuilder.buildRegistrationResponse({
        credential,
        clientDataJson: Uint8Array.of(8),
        clientExtensionResults: { credProps: { rk: true } },
      });
      expect(response).toStrictEqual({
        id: "AQIDBA",
        rawId: "AQIDBA",
        type: "public-key",
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: "CA",
          authenticatorData: "BQ",
          transports: ["internal", "hybrid"],
          publicKey: "Bg",
          publicKeyAlgorithm: -7,
          attestationObject: "Bw",
        },
        clientExtensionResults: { credProps: { rk: true } },
      });
    });
  });

  describe("::buildAuthenticationResponse", () => {
    it("should build the AuthenticationResponseJSON of a passbolt credential", () => {
      expect.assertions(1);
      const response = PublicKeyCredentialJsonBuilder.buildAuthenticationResponse({
        credentialId: Uint8Array.of(1, 2, 3, 4),
        userHandle: Uint8Array.of(5),
        clientDataJson: Uint8Array.of(6),
        assertion: { authenticatorData: Uint8Array.of(7), signature: Uint8Array.of(8) },
        clientExtensionResults: {},
      });
      expect(response).toStrictEqual({
        id: "AQIDBA",
        rawId: "AQIDBA",
        type: "public-key",
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: "Bg",
          authenticatorData: "Bw",
          signature: "CA",
          userHandle: "BQ",
        },
        clientExtensionResults: {},
      });
    });
  });
});
