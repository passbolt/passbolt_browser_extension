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
import { createHash, createPublicKey, verify } from "crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PasskeyPrfService from "./passkeyPrfService";
import ValidatePasskeySecretService from "./validatePasskeySecretService";
import { COSE_ALGORITHM_ES256 } from "../../utils/webauthn/coseKey";
import SecretDataV5PasskeyEntity from "passbolt-styleguide/src/shared/models/entity/secretData/secretDataV5PasskeyEntity";
import ResourceMetadataEntity from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import WebauthnClientService from "./webauthnClientService";
import { PASSBOLT_AAGUID } from "../../utils/webauthn/authenticatorDataBuilder";
import Base64UrlConvert from "../../../common/format/base64UrlConvert";
import Uint8ArrayConvert from "../../utils/format/uint8ArrayConvert";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { relyingPartyCreationOptionsToBridgeDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import { relyingPartyRequestOptionsToBridgeDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";

const ORIGIN = "https://www.example.com";
const RP_ID = "example.com";
// SHA-256("example.com")
const EXAMPLE_COM_RP_ID_HASH = "A379A6F6EEAFB9A55E378C118034E2751E682FAB9F2D30AB13D2125586CE1947";

describe("PasskeyAuthenticatorService", () => {
  describe("PasskeyAuthenticatorService::makeCredential", () => {
    it("should create an ES256 credential with its key material and a none attestation", async () => {
      expect.assertions(8);
      const credential = await PasskeyAuthenticatorService.makeCredential({
        rpId: RP_ID,
        userVerified: true,
      });

      expect(credential.credentialId).toHaveLength(16);
      // PKCS#8 with the public key, as WebCrypto exports a P-256 key.
      expect(credential.privateKey).toHaveLength(138);
      expect(credential.publicKey).toHaveLength(91);
      expect(credential.hmacCredentials.credWithUv).toHaveLength(32);
      expect(credential.hmacCredentials.credWithoutUv).toHaveLength(32);
      expect(credential.hmacCredentials.credWithUv).not.toStrictEqual(credential.hmacCredentials.credWithoutUv);
      // rpIdHash | flags UP UV BE BS AT | counter 0 | AAGUID | credential id length 16 | credential id | COSE key
      expect(Uint8ArrayConvert.toHex(credential.authenticatorData.subarray(0, 55))).toStrictEqual(
        `${EXAMPLE_COM_RP_ID_HASH}5D00000000${PASSBOLT_AAGUID.replace(/-/g, "").toUpperCase()}0010`,
      );
      // {"fmt": "none", "attStmt": {}, "authData": <148 bytes>}
      expect(Uint8ArrayConvert.toHex(credential.attestationObject.subarray(0, 30))).toStrictEqual(
        "A363666D74646E6F6E656761747453746D74A0686175746844617461" + "5894",
      );
    });

    it("should not set the user verified flag when the user was not verified", async () => {
      expect.assertions(1);
      const credential = await PasskeyAuthenticatorService.makeCredential({
        rpId: RP_ID,
        userVerified: false,
      });
      expect(credential.authenticatorData[32]).toStrictEqual(0x59);
    });
  });

  describe("PasskeyAuthenticatorService::getAssertion", () => {
    it("should sign the authenticator data and the hash of the client data in DER", async () => {
      expect.assertions(2);
      const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
      const clientDataJson = new TextEncoder().encode('{"type":"webauthn.get"}');

      const assertion = await PasskeyAuthenticatorService.getAssertion({
        rpId: RP_ID,
        clientDataJson,
        userVerified: false,
        privateKey: keyPair.privateKey,
      });

      expect(Uint8ArrayConvert.toHex(assertion.authenticatorData)).toStrictEqual(`${EXAMPLE_COM_RP_ID_HASH}1900000000`);
      const publicKey = createPublicKey({
        key: await crypto.subtle.exportKey("jwk", keyPair.publicKey),
        format: "jwk",
      });
      const signedData = Buffer.concat([
        assertion.authenticatorData,
        createHash("sha256").update(clientDataJson).digest(),
      ]);
      expect(verify("sha256", signedData, { key: publicKey, dsaEncoding: "der" }, assertion.signature)).toStrictEqual(
        true,
      );
    });
  });

  describe("PasskeyAuthenticatorService::truncateUserText", () => {
    it("should keep a text of 255 code points or less", () => {
      expect.assertions(1);
      const text = "\u{1F511}".repeat(255);
      expect(PasskeyAuthenticatorService.truncateUserText(text)).toStrictEqual(text);
    });

    it("should truncate a longer text to 255 code points, without splitting a surrogate pair", () => {
      expect.assertions(1);
      const text = `a${"\u{1F511}".repeat(255)}`;
      expect(PasskeyAuthenticatorService.truncateUserText(text)).toStrictEqual(`a${"\u{1F511}".repeat(254)}`);
    });

    it("should not split a grapheme cluster made of several code points", () => {
      expect.assertions(1);
      // "e" followed by a combining acute accent: two code points, one grapheme cluster.
      const text = `${"a".repeat(254)}e\u0301`;
      expect(PasskeyAuthenticatorService.truncateUserText(text)).toStrictEqual("a".repeat(254));
    });
  });

  describe("PasskeyAuthenticatorService interoperability with a relying party (@simplewebauthn/server)", () => {
    /**
     * Register a passkey for the relying party example.com the way passbolt does, and verify it as the relying party.
     * @param {object} params
     * @param {boolean} params.userVerified Whether the user was verified.
     * @param {object} [params.extensions] The extensions the relying party asks for.
     * @returns {Promise<object>} The relying party verification, the passbolt secret and metadata and the extension
     *   outputs.
     */
    const register = async ({ userVerified, extensions }) => {
      const optionsJson = await generateRegistrationOptions({
        rpName: "Example",
        rpID: RP_ID,
        userName: "ada@example.com",
        userDisplayName: "Ada Lovelace",
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
        extensions,
      });
      const options = new PasskeyCredentialCreationOptionsEntity(relyingPartyCreationOptionsToBridgeDto(optionsJson));
      const { rpId, clientDataJson } = WebauthnClientService.prepareCreate(ORIGIN, options);
      const credential = await PasskeyAuthenticatorService.makeCredential({ rpId, userVerified });
      const prfKey = await PasskeyPrfService.importSecret(credential.hmacCredentials.credWithUv);
      const clientExtensionResults = await WebauthnClientService.getCreateExtensionResults(options, prfKey);
      const response = WebauthnClientService.buildRegistrationResponse({
        credential,
        clientDataJson,
        clientExtensionResults,
      });
      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: optionsJson.challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: userVerified,
      });
      // The secret passbolt stores, built as the registration will build it.
      const secret = SecretDataV5PasskeyEntity.createFromDefault({
        username: optionsJson.user.name,
        passkey: {
          rp_id: rpId,
          credential_id: Base64UrlConvert.toBase64Url(credential.credentialId),
          algorithm: COSE_ALGORITHM_ES256,
          private_key: Base64UrlConvert.toBase64Url(credential.privateKey),
          hmac_credentials: {
            algorithm: "hmac-sha256",
            cred_with_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithUv),
            cred_without_uv: Base64UrlConvert.toBase64Url(credential.hmacCredentials.credWithoutUv),
          },
        },
      });
      const metadata = new ResourceMetadataEntity({
        ...resourcePasskeyDto().metadata,
        uris: [ORIGIN],
        passkey: {
          rp_id: rpId,
          credential_id: Base64UrlConvert.toBase64Url(credential.credentialId),
          user_handle: optionsJson.user.id,
          prf_support: true,
        },
      });
      return { verification, secret, metadata, clientExtensionResults };
    };

    /**
     * Sign in to the relying party example.com with a passkey the way passbolt does, and verify it as the relying party.
     * @param {object} params
     * @param {object} params.registrationInfo The registration the relying party stored.
     * @param {SecretDataV5PasskeyEntity} params.secret The passbolt secret of the passkey.
     * @param {ResourceMetadataEntity} params.metadata The passbolt metadata of the passkey.
     * @param {boolean} params.userVerified Whether the user was verified.
     * @param {boolean} params.discoverable Whether the relying party lets the user pick the account (no allowCredentials).
     * @param {object} [params.extensions] The extensions the relying party asks for.
     * @returns {Promise<object>} The relying party verification, the response and the extension outputs.
     */
    const authenticate = async ({ registrationInfo, secret, metadata, userVerified, discoverable, extensions }) => {
      const optionsJson = await generateAuthenticationOptions({
        rpID: RP_ID,
        allowCredentials: discoverable ? [] : [{ id: registrationInfo.credential.id }],
        userVerification: userVerified ? "required" : "discouraged",
      });
      const options = new PasskeyCredentialRequestOptionsEntity(
        relyingPartyRequestOptionsToBridgeDto({ ...optionsJson, extensions }),
      );
      const { rpId, clientDataJson } = WebauthnClientService.prepareGet(ORIGIN, options);
      const { credentialId, userHandle, privateKey, prfKey } = await ValidatePasskeySecretService.validate(
        secret,
        metadata,
        rpId,
      );
      const assertion = await PasskeyAuthenticatorService.getAssertion({
        rpId,
        clientDataJson,
        userVerified,
        privateKey,
      });
      const clientExtensionResults = await WebauthnClientService.getGetExtensionResults(options, credentialId, prfKey);
      const response = WebauthnClientService.buildAuthenticationResponse({
        credentialId,
        userHandle,
        clientDataJson,
        assertion,
        clientExtensionResults,
      });
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: optionsJson.challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        credential: registrationInfo.credential,
        requireUserVerification: userVerified,
      });
      return { verification, response, clientExtensionResults };
    };

    it("should register a multi-device, backed up passkey with the passbolt AAGUID and a zero counter", async () => {
      expect.assertions(8);
      const { verification, clientExtensionResults } = await register({
        userVerified: true,
        extensions: { credProps: true },
      });

      expect(verification.verified).toStrictEqual(true);
      const { registrationInfo } = verification;
      expect(registrationInfo.fmt).toStrictEqual("none");
      expect(registrationInfo.aaguid).toStrictEqual(PASSBOLT_AAGUID);
      expect(registrationInfo.credentialDeviceType).toStrictEqual("multiDevice");
      expect(registrationInfo.credentialBackedUp).toStrictEqual(true);
      expect(registrationInfo.userVerified).toStrictEqual(true);
      expect(registrationInfo.credential.counter).toStrictEqual(0);
      expect(clientExtensionResults).toStrictEqual({ credProps: { rk: true } });
    });

    it("should register a passkey without user verification when the relying party does not require it", async () => {
      expect.assertions(2);
      const { verification } = await register({ userVerified: false });
      expect(verification.verified).toStrictEqual(true);
      expect(verification.registrationInfo.userVerified).toStrictEqual(false);
    });

    it.each([
      ["with allowCredentials and user verification", { userVerified: true, discoverable: false }],
      ["as a discoverable credential, without user verification", { userVerified: false, discoverable: true }],
    ])("should sign in %s", async (_, { userVerified, discoverable }) => {
      expect.assertions(5);
      const { verification: registration, secret, metadata } = await register({ userVerified });

      const { verification, response } = await authenticate({
        registrationInfo: registration.registrationInfo,
        secret,
        metadata,
        userVerified,
        discoverable,
      });

      expect(verification.verified).toStrictEqual(true);
      expect(verification.authenticationInfo.newCounter).toStrictEqual(0);
      expect(verification.authenticationInfo.userVerified).toStrictEqual(userVerified);
      expect(verification.authenticationInfo.credentialBackedUp).toStrictEqual(true);
      expect(response.response.userHandle).toStrictEqual(metadata.passkey.userHandle);
    });

    it("should give the same prf results at registration and at sign in", async () => {
      expect.assertions(3);
      const prfInputs = { eval: { first: "Zmlyc3Q", second: "c2Vjb25k" } };
      const {
        verification: registration,
        secret,
        metadata,
        clientExtensionResults: registrationResults,
      } = await register({
        userVerified: true,
        extensions: { prf: prfInputs },
      });

      const { clientExtensionResults: authenticationResults } = await authenticate({
        registrationInfo: registration.registrationInfo,
        secret,
        metadata,
        userVerified: true,
        discoverable: false,
        extensions: { prf: { evalByCredential: { [secret.credentialId]: prfInputs.eval } } },
      });

      expect(registrationResults.prf.enabled).toStrictEqual(true);
      expect(registrationResults.prf.results.first).not.toStrictEqual(registrationResults.prf.results.second);
      expect(authenticationResults.prf.results).toStrictEqual(registrationResults.prf.results);
    });

    it("should give prf results at sign in for a passkey registered without prf", async () => {
      expect.assertions(3);
      const {
        verification: registration,
        secret,
        metadata,
        clientExtensionResults: registrationResults,
      } = await register({ userVerified: true });

      const { clientExtensionResults: authenticationResults } = await authenticate({
        registrationInfo: registration.registrationInfo,
        secret,
        metadata,
        userVerified: true,
        discoverable: false,
        extensions: { prf: { eval: { first: "Zmlyc3Q" } } },
      });

      expect(registrationResults.prf).toBeUndefined();
      expect(authenticationResults.prf.results.first).toHaveLength(43);
      expect(authenticationResults.prf.results.second).toBeUndefined();
    });
  });
});
