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
import { getPublicSuffix, parse } from "tldts";
import { isValidPasskeyRpId } from "passbolt-styleguide/src/shared/utils/passkeyRpIdUtils";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";
import { COSE_ALGORITHM_ES256 } from "../../utils/webauthn/coseKey";
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";
import { PUBLIC_KEY_CREDENTIAL_TYPE } from "../../model/entity/passkey/abstractPasskeyOptionsEntity";

const CROSS_PLATFORM_ATTACHMENT = "cross-platform";
/** Passbolt passkeys are used on the device itself or, synced, on another one. */
const PASSBOLT_TRANSPORTS = ["internal", "hybrid"];
const PASSBOLT_ATTACHMENT = "platform";
const LARGE_BLOB_REQUIRED = "required";
const PUBLIC_SUFFIX_OPTIONS = { allowPrivateDomains: true };

/**
 * The part of WebAuthn the browser plays and passbolt takes over when it answers a request (WebAuthn 5.1.3, 5.1.4):
 * checking the options against the origin, the client data, the extension outputs and the response.
 * Every check that fails before passbolt takes the request steps aside: the browser then applies the same check and
 * throws the error WebAuthn defines, or serves the request with another authenticator.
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
    const rpId = WebauthnClientService.determineRpId(origin, options.rpId);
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
    const clientDataJson = WebauthnClientService.buildClientDataJson("webauthn.create", options.challenge, origin);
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
    const rpId = WebauthnClientService.determineRpId(origin, options.rpId);
    // A conditional get keeps allowCredentials as a filter of the passkeys offered, but empties it before extensions.
    const extensionAllowCredentialIds = mediation === "conditional" ? [] : options.allowCredentialIds;
    WebauthnClientService.assertPrfGetInputs(options.prf, extensionAllowCredentialIds);
    // Passbolt passkeys have no large blob to write; support is not valid on get (WebAuthn 10.1.5). A read is answered
    // without a blob.
    if (options.largeBlob?.support !== undefined || options.largeBlob?.write !== undefined) {
      throw new PasskeyStepAsideError("The page asked for large blob support or a write.");
    }
    const clientDataJson = WebauthnClientService.buildClientDataJson("webauthn.get", options.challenge, origin);
    return { rpId, clientDataJson };
  }

  /**
   * Determine the relying party id (WebAuthn 5.1.3 step 8, 5.1.4.1 step 7): the host of the origin, or the id the page
   * asked for when it is equal to the host or a registrable domain suffix of it (HTML "is a registrable domain suffix of
   * or is equal to"): neither a public suffix nor inside the public suffix of the host. Public suffixes include the
   * private section of the Public Suffix List, as in Chrome and Firefox.
   * @param {string} origin The origin of the calling document.
   * @param {string} [requestedRpId] The relying party id the page asked for.
   * @returns {string}
   * @throws {PasskeyStepAsideError} If the host is an IP address or ends with a dot, the id is not allowed for the
   *   origin (the browser may still accept it through related origins), or the id is not a domain name a passkey
   *   resource can store.
   */
  static determineRpId(origin, requestedRpId) {
    const host = new URL(origin).hostname;
    if (parse(host).isIp) {
      throw new PasskeyStepAsideError("The origin host is an IP address.");
    }
    // tldts drops a trailing dot, so a public suffix written with one would pass for a registrable domain.
    if (host.endsWith(".")) {
      throw new PasskeyStepAsideError("The origin host ends with a dot.");
    }
    const rpId = requestedRpId ?? host;
    if (rpId !== host) {
      // The URL parser accepted the host: with tldts' stricter validation, a label edged with a hyphen would give no
      // public suffix and pass the last check.
      const isRegistrableSuffix =
        host.endsWith(`.${rpId}`) &&
        getPublicSuffix(rpId, PUBLIC_SUFFIX_OPTIONS) !== rpId &&
        !`.${getPublicSuffix(host, { ...PUBLIC_SUFFIX_OPTIONS, validateHostname: false })}`.endsWith(`.${rpId}`);
      if (!isRegistrableSuffix) {
        throw new PasskeyStepAsideError("The relying party id is not a registrable domain suffix of the origin host.");
      }
    }
    if (!isValidPasskeyRpId(rpId)) {
      throw new PasskeyStepAsideError("The relying party id is not a domain name a passkey resource can store.");
    }
    return rpId;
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
      pubKeyCredParams.some((param) => param.type === PUBLIC_KEY_CREDENTIAL_TYPE && param.alg === COSE_ALGORITHM_ES256);
    if (!acceptsEs256) {
      throw new PasskeyStepAsideError("The page does not accept ES256.");
    }
  }

  /**
   * Build the client data JSON (WebAuthn 5.8.1.1). Passbolt only serves top documents: crossOrigin is false and
   * topOrigin absent. JSON.stringify keeps the key order WebAuthn requires and escapes
   * these values as it does.
   * @param {string} type "webauthn.create" or "webauthn.get".
   * @param {Uint8Array} challenge The challenge of the page.
   * @param {string} origin The origin of the calling document.
   * @returns {Uint8Array} The UTF-8 bytes.
   * @private
   */
  static buildClientDataJson(type, challenge, origin) {
    const clientData = { type, challenge: Base64UrlConvert.toBase64Url(challenge), origin, crossOrigin: false };
    return new TextEncoder().encode(JSON.stringify(clientData));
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

  /**
   * Build the RegistrationResponseJSON of a new credential (WebAuthn 5.1, toJSON()).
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
        publicKeyAlgorithm: COSE_ALGORITHM_ES256,
        attestationObject: Base64UrlConvert.toBase64Url(credential.attestationObject),
      },
      clientExtensionResults,
    };
  }

  /**
   * Build the AuthenticationResponseJSON of an assertion (WebAuthn 5.1, toJSON()).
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

export default WebauthnClientService;
