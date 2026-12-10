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
import { PUBLIC_KEY_CREDENTIAL_TYPE } from "../../model/entity/passkey/abstractPasskeyOptionsEntity";
import { PASSKEY_ES256_ALGORITHM } from "passbolt-styleguide/src/shared/constants/passkey.const";

/** Passbolt passkeys are used on the device itself or, synced, on another one. */
const PASSBOLT_TRANSPORTS = ["internal", "hybrid"];
const PASSBOLT_ATTACHMENT = "platform";

/**
 * Builds the JSON of the credentials passbolt answers the page with (WebAuthn 5.1, toJSON()).
 */
class PublicKeyCredentialJsonBuilder {
  /**
   * Build the RegistrationResponseJSON of a new credential.
   * @param {object} params
   * @param {object} params.credential What PasskeyAuthenticatorService.makeCredential returned.
   * @param {Uint8Array} params.clientDataJson The client data.
   * @param {object} params.clientExtensionResults The client extension outputs.
   * @returns {object}
   */
  static buildRegistrationResponse({ credential, clientDataJson, clientExtensionResults }) {
    const id = Base64UrlConvert.toBase64Url(credential.credentialId);
    return {
      id,
      rawId: id,
      type: PUBLIC_KEY_CREDENTIAL_TYPE,
      authenticatorAttachment: PASSBOLT_ATTACHMENT,
      response: {
        clientDataJSON: Base64UrlConvert.toBase64Url(clientDataJson),
        authenticatorData: Base64UrlConvert.toBase64Url(credential.authenticatorData),
        transports: PASSBOLT_TRANSPORTS,
        publicKey: Base64UrlConvert.toBase64Url(credential.publicKey),
        publicKeyAlgorithm: PASSKEY_ES256_ALGORITHM,
        attestationObject: Base64UrlConvert.toBase64Url(credential.attestationObject),
      },
      clientExtensionResults,
    };
  }

  /**
   * Build the AuthenticationResponseJSON of an assertion.
   * @param {object} params
   * @param {Uint8Array} params.credentialId The id of the credential that answers.
   * @param {Uint8Array} params.userHandle The user handle of that credential.
   * @param {Uint8Array} params.clientDataJson The client data.
   * @param {object} params.assertion What PasskeyAuthenticatorService.getAssertion returned.
   * @param {object} params.clientExtensionResults The client extension outputs.
   * @returns {object}
   */
  static buildAuthenticationResponse({ credentialId, userHandle, clientDataJson, assertion, clientExtensionResults }) {
    const id = Base64UrlConvert.toBase64Url(credentialId);
    return {
      id,
      rawId: id,
      type: PUBLIC_KEY_CREDENTIAL_TYPE,
      authenticatorAttachment: PASSBOLT_ATTACHMENT,
      response: {
        clientDataJSON: Base64UrlConvert.toBase64Url(clientDataJson),
        authenticatorData: Base64UrlConvert.toBase64Url(assertion.authenticatorData),
        signature: Base64UrlConvert.toBase64Url(assertion.signature),
        userHandle: Base64UrlConvert.toBase64Url(userHandle),
      },
      clientExtensionResults,
    };
  }
}

export default PublicKeyCredentialJsonBuilder;
