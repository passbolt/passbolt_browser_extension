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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";

const PRF_SALT_PREFIX = new TextEncoder().encode("WebAuthn PRF");
export const PRF_SECRET_LENGTH = 32;

/**
 * The prf extension (WebAuthn 10.1.4), backed by one HMAC-SHA-256 secret per passkey, the CXF cred_with_uv. Its
 * output does not depend on user verification, as WebAuthn allows for authenticators without hmac-secret.
 */
class PasskeyPrfService {
  /**
   * Check the prf inputs of a create() call before passbolt takes it.
   * @param {object} [prf] The prf inputs, bytes as the passkey bridge relays them.
   * @throws {PasskeyStepAsideError} If evalByCredential is given: the browser throws NotSupportedError.
   */
  static assertCreateInputs(prf) {
    if (prf?.evalByCredential !== undefined) {
      throw new PasskeyStepAsideError("The prf evalByCredential input is not supported on create.");
    }
  }

  /**
   * Check the prf inputs of a get() call before passbolt takes it.
   * @param {object} [prf] The prf inputs, bytes as the passkey bridge relays them.
   * @param {Array<Uint8Array>} allowCredentialIds The ids of the credentials the page accepts.
   * @throws {PasskeyStepAsideError} If evalByCredential is given without allowCredentials (the browser throws
   *   NotSupportedError), or has a key that is not the base64url id of an allowed credential (SyntaxError).
   */
  static assertGetInputs(prf, allowCredentialIds) {
    const credentialIds = Object.keys(prf?.evalByCredential ?? {});
    if (credentialIds.length === 0) {
      return;
    }
    if (allowCredentialIds.length === 0) {
      throw new PasskeyStepAsideError("The prf evalByCredential input needs allowCredentials.");
    }
    for (const credentialId of credentialIds) {
      if (!PasskeyPrfService.isAllowedCredentialId(credentialId, allowCredentialIds)) {
        throw new PasskeyStepAsideError("The prf evalByCredential input has a key that is not an allowed credential.");
      }
    }
  }

  /**
   * Whether a key of evalByCredential is the base64url id of an allowed credential.
   * @param {string} credentialId The key.
   * @param {Array<Uint8Array>} allowCredentialIds The ids of the credentials the page accepts.
   * @returns {boolean}
   * @private
   */
  static isAllowedCredentialId(credentialId, allowCredentialIds) {
    let bytes;
    try {
      bytes = Base64UrlConvert.fromBase64Url(credentialId);
    } catch {
      return false;
    }
    return bytes.length > 0 && allowCredentialIds.some((allowed) => PasskeyPrfService.areEqual(allowed, bytes));
  }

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
    return { enabled: true, results: await PasskeyPrfService.evaluate(prf.eval, key) };
  }

  /**
   * Get the prf output of a get() call: the results of the evalByCredential entry of the credential, else of eval.
   * @param {object} prf The prf inputs, bytes as the passkey bridge relays them.
   * @param {Uint8Array} credentialId The id of the credential that answers.
   * @param {CryptoKey} key The prf secret of that credential.
   * @returns {Promise<{results?: {first: string, second?: string}}>} Results in base64url.
   */
  static async evaluateOnGet(prf, credentialId, key) {
    const entry = Object.entries(prf.evalByCredential ?? {}).find(([id]) =>
      PasskeyPrfService.isAllowedCredentialId(id, [credentialId]),
    );
    const values = entry?.[1] ?? prf.eval;
    if (!values) {
      return {};
    }
    return { results: await PasskeyPrfService.evaluate(values, key) };
  }

  /**
   * Evaluate the PRF on the first and, if given, the second input.
   * @param {{first: {$bytes: string}, second?: {$bytes: string}}} values The inputs.
   * @param {CryptoKey} key The prf secret.
   * @returns {Promise<{first: string, second?: string}>} The 32 bytes outputs in base64url.
   * @private
   */
  static async evaluate(values, key) {
    const results = { first: await PasskeyPrfService.evaluateOne(values.first, key) };
    if (values.second) {
      results.second = await PasskeyPrfService.evaluateOne(values.second, key);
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
    const bytes = Base64UrlConvert.fromBase64Url(input.$bytes);
    const salt = await crypto.subtle.digest(
      "SHA-256",
      Uint8ArrayConvert.concat([PRF_SALT_PREFIX, Uint8Array.of(0), bytes]),
    );
    const output = await crypto.subtle.sign("HMAC", key, salt);
    return Base64UrlConvert.toBase64Url(new Uint8Array(output));
  }

  /**
   * Whether two byte arrays are equal.
   * @param {Uint8Array} bytesA The first array.
   * @param {Uint8Array} bytesB The second array.
   * @returns {boolean}
   * @private
   */
  static areEqual(bytesA, bytesB) {
    return bytesA.length === bytesB.length && bytesA.every((byte, index) => byte === bytesB[index]);
  }
}

export default PasskeyPrfService;
