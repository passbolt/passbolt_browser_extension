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
import { PASSKEY_ES256_ALGORITHM } from "passbolt-styleguide/src/shared/constants/passkey.const";
import ClientDataBuilder from "../../utils/webauthn/clientDataBuilder";
import RpIdUtils from "../../utils/webauthn/rpIdUtils";
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";
import { PUBLIC_KEY_CREDENTIAL_TYPE } from "../../model/entity/passkey/abstractPasskeyOptionsEntity";

const CROSS_PLATFORM_ATTACHMENT = "cross-platform";
const LARGE_BLOB_REQUIRED = "required";

/**
 * The WebAuthn client steps passbolt performs instead of the browser when it answers a request (WebAuthn 5.1.3,
 * 5.1.4): checking the options of the page, and getting the extension outputs. A failed check throws
 * PasskeyStepAsideError.
 */
class WebauthnClientService {
  /**
   * Check a create() request and get its relying party id and client data.
   * @param {string} origin The origin of the calling document, verified from the port sender.
   * @param {PasskeyCredentialCreationOptionsEntity} options The options of the page.
   * @returns {{rpId: string, clientDataJson: Uint8Array}}
   * @throws {PasskeyStepAsideError} If passbolt cannot serve the request.
   */
  static prepareCreate(origin, options) {
    const rpId = RpIdUtils.determine(origin, options.rpId);
    WebauthnClientService.assertEs256Accepted(options.pubKeyCredParams);
    if (options.authenticatorAttachment === CROSS_PLATFORM_ATTACHMENT) {
      throw new PasskeyStepAsideError("The page asked for a roaming authenticator.");
    }
    WebauthnClientService.assertPrfCreateInputs(options.prf);
    // Passbolt passkeys have no large blob. read and write are not valid on create (WebAuthn 10.1.5).
    const largeBlob = options.largeBlob;
    if (largeBlob?.support === LARGE_BLOB_REQUIRED || largeBlob?.read !== undefined || largeBlob?.write !== undefined) {
      throw new PasskeyStepAsideError("The page asked for a large blob.");
    }
    const clientDataJson = ClientDataBuilder.build("webauthn.create", options.challenge, origin);
    return { rpId, clientDataJson };
  }

  /**
   * Check a get() request and get its relying party id and client data.
   * @param {string} origin The origin of the calling document, verified from the port sender.
   * @param {PasskeyCredentialRequestOptionsEntity} options The options of the page.
   * @param {string} [mediation] The mediation the page asked for.
   * @returns {{rpId: string, clientDataJson: Uint8Array}}
   * @throws {PasskeyStepAsideError} If passbolt cannot serve the request.
   */
  static prepareGet(origin, options, mediation) {
    const rpId = RpIdUtils.determine(origin, options.rpId);
    // A conditional get keeps allowCredentials as a filter of the passkeys offered, but empties it before extensions.
    const extensionAllowCredentialIds = mediation === "conditional" ? [] : options.allowCredentialIds;
    WebauthnClientService.assertPrfGetInputs(options.prf, extensionAllowCredentialIds);
    // Passbolt passkeys have no large blob to write; support is not valid on get (WebAuthn 10.1.5). A read is answered
    // without a blob.
    if (options.largeBlob?.support !== undefined || options.largeBlob?.write !== undefined) {
      throw new PasskeyStepAsideError("The page asked for large blob support or a write.");
    }
    const clientDataJson = ClientDataBuilder.build("webauthn.get", options.challenge, origin);
    return { rpId, clientDataJson };
  }

  /**
   * Assert that the page accepts ES256, the only algorithm of passbolt. An empty list means ES256 and RS256.
   * @param {Array<{type: string, alg: number}>} pubKeyCredParams The parameters of the page.
   * @throws {PasskeyStepAsideError} If ES256 is not among them.
   * @private
   */
  static assertEs256Accepted(pubKeyCredParams) {
    const acceptsEs256 =
      pubKeyCredParams.length === 0 ||
      pubKeyCredParams.some(
        (param) => param.type === PUBLIC_KEY_CREDENTIAL_TYPE && param.alg === PASSKEY_ES256_ALGORITHM,
      );
    if (!acceptsEs256) {
      throw new PasskeyStepAsideError("The page does not accept ES256.");
    }
  }

  /**
   * Check the prf inputs of a create() call.
   * @param {object} [prf] The prf inputs, bytes as the passkey bridge relays them.
   * @throws {PasskeyStepAsideError} If evalByCredential is given: the browser throws NotSupportedError.
   * @private
   */
  static assertPrfCreateInputs(prf) {
    if (prf?.evalByCredential !== undefined) {
      throw new PasskeyStepAsideError("The prf evalByCredential input is not supported on create.");
    }
  }

  /**
   * Check the prf inputs of a get() call.
   * @param {object} [prf] The prf inputs, bytes as the passkey bridge relays them.
   * @param {Array<Uint8Array>} allowCredentialIds The ids of the credentials the page accepts.
   * @throws {PasskeyStepAsideError} If evalByCredential is given without allowCredentials (the browser throws
   *   NotSupportedError), or has a key that is not the base64url id of an allowed credential (SyntaxError).
   * @private
   */
  static assertPrfGetInputs(prf, allowCredentialIds) {
    const credentialIds = Object.keys(prf?.evalByCredential ?? {});
    if (credentialIds.length === 0) {
      return;
    }

    if (allowCredentialIds.length === 0) {
      throw new PasskeyStepAsideError("The prf evalByCredential input needs allowCredentials.");
    }

    for (const credentialId of credentialIds) {
      if (!WebauthnClientService.isAllowedCredentialId(credentialId, allowCredentialIds)) {
        throw new PasskeyStepAsideError("The prf evalByCredential input has a key that is not an allowed credential.");
      }
    }
  }

  /**
   * Whether a key of the prf evalByCredential input is the base64url id of an allowed credential.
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

    return bytes.length > 0 && allowCredentialIds.some((allowed) => Uint8ArrayConvert.areEqual(allowed, bytes));
  }

  /**
   * Get the client extension outputs of a create() call, only for the extensions the page asked for.
   * @param {PasskeyCredentialCreationOptionsEntity} options The options of the page.
   * @param {CryptoKey} prfKey The prf secret of the new credential.
   * @returns {Promise<object>}
   */
  static async getCreateExtensionResults(options, prfKey) {
    const results = {};
    if (options.isCredPropsRequested) {
      // Passbolt passkeys are always discoverable.
      results.credProps = { rk: true };
    }
    if (options.prf) {
      results.prf = await EvaluatePasskeyPrfService.evaluateOnCreate(options.prf, prfKey);
    }
    if (options.largeBlob) {
      // prepareCreate stepped aside from a required large blob.
      results.largeBlob = { supported: false };
    }
    return results;
  }

  /**
   * Get the client extension outputs of a get() call, only for the extensions the page asked for.
   * @param {PasskeyCredentialRequestOptionsEntity} options The options of the page.
   * @param {Uint8Array} credentialId The id of the credential that answers.
   * @param {CryptoKey|null} prfKey The prf secret of that credential, null if it has none.
   * @returns {Promise<object>}
   */
  static async getGetExtensionResults(options, credentialId, prfKey) {
    const results = {};
    if (options.prf) {
      // Without a prf secret, an empty output without results (WebAuthn 10.1.4).
      results.prf = prfKey ? await EvaluatePasskeyPrfService.evaluateOnGet(options.prf, credentialId, prfKey) : {};
    }
    if (options.largeBlob?.read === true) {
      // A read without a blob (WebAuthn 10.1.5).
      results.largeBlob = {};
    }
    return results;
  }
}

export default WebauthnClientService;
