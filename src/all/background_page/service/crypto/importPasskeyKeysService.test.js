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
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import { defaultSecretDataV5PasskeyDto } from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity.test.data";
import { defaultPasskeySecretDto } from "passbolt-styleguide/src/shared/models/entity/passkey/passkeySecretEntity.test.data";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyCredentialUnavailableError from "../../error/passkeyCredentialUnavailableError";
import EvaluatePasskeyPrfService from "./evaluatePasskeyPrfService";
import ImportPasskeyKeysService from "./importPasskeyKeysService";

/**
 * The default secret with passkey properties overridden.
 * @param {object} passkeyData The passkey properties to override.
 * @returns {SecretDataV5PasskeyEntity}
 */
const passkeySecret = (passkeyData) =>
  new SecretDataV5PasskeyEntity(defaultSecretDataV5PasskeyDto({ passkey: defaultPasskeySecretDto(passkeyData) }));

describe("ImportPasskeyKeysService", () => {
  describe("::importKeys", () => {
    it("should import the private key and the prf key, not extractable", async () => {
      expect.assertions(4);
      const secretDto = defaultSecretDataV5PasskeyDto();

      const { privateKey, prfKey } = await ImportPasskeyKeysService.importKeys(
        new SecretDataV5PasskeyEntity(secretDto),
      );

      expect(privateKey.extractable).toStrictEqual(false);
      expect(privateKey.algorithm).toStrictEqual({ name: "ECDSA", namedCurve: "P-256" });
      expect(prfKey.extractable).toStrictEqual(false);
      // The prf key is cred_with_uv: same output as the imported secret.
      const expectedPrfKey = await EvaluatePasskeyPrfService.importSecret(
        Base64UrlConvert.fromBase64Url(secretDto.passkey.hmac_credentials.cred_with_uv),
      );
      const prf = { eval: { first: { $bytes: "AQ" } } };
      expect(await EvaluatePasskeyPrfService.evaluateOnCreate(prf, prfKey)).toStrictEqual(
        await EvaluatePasskeyPrfService.evaluateOnCreate(prf, expectedPrfKey),
      );
    });

    it("should import no prf key for a passkey without hmac credentials", async () => {
      expect.assertions(1);
      const { prfKey } = await ImportPasskeyKeysService.importKeys(passkeySecret({ hmac_credentials: undefined }));
      expect(prfKey).toBeNull();
    });

    it("should refuse a private key that is not a P-256 key", async () => {
      expect.assertions(1);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, true, ["sign"]);
      const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey));
      const secret = passkeySecret({ private_key: Base64UrlConvert.toBase64Url(pkcs8) });
      await expect(ImportPasskeyKeysService.importKeys(secret)).rejects.toThrow(PasskeyCredentialUnavailableError);
    });

    it("should refuse a private key that is not PKCS#8", async () => {
      expect.assertions(1);
      const secret = passkeySecret({ private_key: "A".repeat(120) });
      await expect(ImportPasskeyKeysService.importKeys(secret)).rejects.toThrow(
        "The passkey key material cannot be used.",
      );
    });
  });
});
