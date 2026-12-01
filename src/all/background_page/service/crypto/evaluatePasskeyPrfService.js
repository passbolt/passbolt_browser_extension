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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";
import AbstractPasskeyOptionsEntity from "../../model/entity/passkey/abstractPasskeyOptionsEntity";

const PRF_SALT_PREFIX = new TextEncoder().encode("WebAuthn PRF");
export const PRF_SECRET_LENGTH = 32;

/**
 * Evaluates the prf extension (WebAuthn 10.1.4), backed by one HMAC-SHA-256 secret per passkey, the CXF cred_with_uv.
 * Its output does not depend on user verification, as WebAuthn allows for authenticators without hmac-secret.
 */
class EvaluatePasskeyPrfService {
  /**
   * Import the prf secret as a non-extractable HMAC-SHA-256 key.
   * @param {Uint8Array} secret The 32 bytes secret.
   * @returns {Promise<CryptoKey>}
   */
  static importSecret(secret) {
    return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }

  /**
   * Get the prf output of a create() call: enabled, and the results of eval when the page gave it.
   * @param {object} prf The prf inputs, bytes as the passkey bridge relays them.
   * @param {CryptoKey} key The prf secret of the new credential.
   * @returns {Promise<{enabled: boolean, results?: {first: string, second?: string}}>} Results in base64url.
   */
  static async evaluateOnCreate(prf, key) {
    if (!prf.eval) {
      return { enabled: true };
    }
    return { enabled: true, results: await EvaluatePasskeyPrfService.evaluate(prf.eval, key) };
  }

  /**
   * Get the prf output of a get() call: the results of the evalByCredential entry of the credential, else of eval.
   * @param {object} prf The prf inputs, bytes as the passkey bridge relays them, checked by WebauthnClientService.
   * @param {Uint8Array} credentialId The id of the credential that answers.
   * @param {CryptoKey} key The prf secret of that credential.
   * @returns {Promise<{results?: {first: string, second?: string}}>} Results in base64url.
   */
  static async evaluateOnGet(prf, credentialId, key) {
    const entry = Object.entries(prf.evalByCredential ?? {}).find(([id]) =>
      Uint8ArrayConvert.areEqual(Base64UrlConvert.fromBase64Url(id), credentialId),
    );
    const values = entry?.[1] ?? prf.eval;
    if (!values) {
      return {};
    }
    return { results: await EvaluatePasskeyPrfService.evaluate(values, key) };
  }

  /**
   * Evaluate the PRF on the first and, if given, the second input.
   * @param {{first: {$bytes: string}, second?: {$bytes: string}}} values The inputs.
   * @param {CryptoKey} key The prf secret.
   * @returns {Promise<{first: string, second?: string}>} The 32 bytes outputs in base64url.
   * @private
   */
  static async evaluate(values, key) {
    const results = { first: await EvaluatePasskeyPrfService.evaluateOne(values.first, key) };
    if (values.second) {
      results.second = await EvaluatePasskeyPrfService.evaluateOne(values.second, key);
    }
    return results;
  }

  /**
   * Evaluate the PRF on one input: HMAC-SHA-256 of SHA-256("WebAuthn PRF" || 0x00 || input).
   * @param {{$bytes: string}} input The input.
   * @param {CryptoKey} key The prf secret.
   * @returns {Promise<string>} The output in base64url.
   * @private
   */
  static async evaluateOne(input, key) {
    const bytes = AbstractPasskeyOptionsEntity.decodeBytes(input);
    const salt = await crypto.subtle.digest(
      "SHA-256",
      Uint8ArrayConvert.concat([PRF_SALT_PREFIX, Uint8Array.of(0), bytes]),
    );
    const output = await crypto.subtle.sign("HMAC", key, salt);
    return Base64UrlConvert.toBase64Url(new Uint8Array(output));
  }
}

export default EvaluatePasskeyPrfService;
