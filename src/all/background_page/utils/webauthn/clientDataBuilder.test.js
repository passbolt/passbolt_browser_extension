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
import ClientDataBuilder from "./clientDataBuilder";

describe("ClientDataBuilder", () => {
  describe("::build", () => {
    it("should build the client data of a top document, keys in the order WebAuthn requires", () => {
      expect.assertions(1);
      const clientDataJson = ClientDataBuilder.build("webauthn.get", Uint8Array.of(1, 2, 3), "https://www.example.com");
      expect(new TextDecoder().decode(clientDataJson)).toStrictEqual(
        '{"type":"webauthn.get","challenge":"AQID","origin":"https://www.example.com","crossOrigin":false}',
      );
    });
  });
});
