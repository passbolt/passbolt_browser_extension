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
import Base64UrlConvert from "../../../../common/format/base64UrlConvert";

/**
 * Turns the registration passbolt answers, in its JSON form, into the PublicKeyCredential the page expects from
 * create(). Runs in the page MAIN world, next to the passkey hook. The objects carry the browser's own prototypes, so
 * instanceof holds; their values are own properties, since the prototype getters only work on the browser's objects.
 */
class PasskeyPageCredentialService {
  /**
   * Build the credential create() resolves with.
   * @param {object} registration The RegistrationResponseJSON passbolt answered.
   * @returns {PublicKeyCredential}
   */
  static fromRegistrationJson(registration) {
    const response = Object.create(AuthenticatorAttestationResponse.prototype);
    defineAttributes(response, {
      clientDataJSON: toArrayBuffer(registration.response.clientDataJSON),
      attestationObject: toArrayBuffer(registration.response.attestationObject),
    });
    defineMethods(response, {
      getTransports: () => [...registration.response.transports],
      getAuthenticatorData: () => toArrayBuffer(registration.response.authenticatorData),
      getPublicKey: () => toArrayBuffer(registration.response.publicKey),
      getPublicKeyAlgorithm: () => registration.response.publicKeyAlgorithm,
    });

    const credential = Object.create(PublicKeyCredential.prototype);
    defineAttributes(credential, {
      id: registration.id,
      rawId: toArrayBuffer(registration.rawId),
      type: registration.type,
      authenticatorAttachment: registration.authenticatorAttachment,
      response: response,
    });
    defineMethods(credential, {
      getClientExtensionResults: () => toClientExtensionResults(registration.clientExtensionResults),
      toJSON: () => structuredClone(registration),
    });
    return credential;
  }
}

/**
 * Define read-only attributes, enumerable as the browser's are.
 * @param {object} target The object.
 * @param {object} attributes The values by name.
 */
function defineAttributes(target, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    Object.defineProperty(target, name, { value, enumerable: true });
  }
}

/**
 * Define methods, not enumerable as the browser's are, and writable as the browser's prototype methods, so a page can
 * replace one on the credential (sites assign toJSON).
 * @param {object} target The object.
 * @param {object} methods The functions by name.
 */
function defineMethods(target, methods) {
  for (const [name, value] of Object.entries(methods)) {
    Object.defineProperty(target, name, { value, writable: true, configurable: true });
  }
}

/**
 * Decode base64url into an ArrayBuffer of the page.
 * @param {string} text The base64url text.
 * @returns {ArrayBuffer}
 */
function toArrayBuffer(text) {
  return Base64UrlConvert.fromBase64Url(text).buffer;
}

/**
 * Turn the extension outputs into what getClientExtensionResults() returns: the prf results as ArrayBuffers.
 * @param {object} results The extension outputs, prf results in base64url.
 * @returns {object}
 */
function toClientExtensionResults(results) {
  const clientExtensionResults = structuredClone(results);
  const prfResults = clientExtensionResults.prf?.results;
  if (prfResults) {
    prfResults.first = toArrayBuffer(prfResults.first);
    if (prfResults.second) {
      prfResults.second = toArrayBuffer(prfResults.second);
    }
  }
  return clientExtensionResults;
}

export default PasskeyPageCredentialService;
