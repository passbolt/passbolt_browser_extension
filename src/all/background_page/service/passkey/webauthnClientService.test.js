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
import WebauthnClientService from "./webauthnClientService";
import EvaluatePasskeyPrfService from "../crypto/evaluatePasskeyPrfService";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";

const ORIGIN = "https://www.example.com";
const CHALLENGE_BASE64URL = "Y2hhbGxlbmdlLWNoYWxsZW5nZS1jaGFsbGVuZ2UtMTI";

const decode = (bytes) => new TextDecoder().decode(bytes);
const createOptions = (data) =>
  new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto(data));
const requestOptions = (data) =>
  new PasskeyCredentialRequestOptionsEntity(defaultPasskeyCredentialRequestOptionsDto(data));

describe("WebauthnClientService", () => {
  describe("WebauthnClientService::prepareCreate", () => {
    it("should return the relying party id and the client data of the create() call", () => {
      expect.assertions(2);
      const { rpId, clientDataJson } = WebauthnClientService.prepareCreate(ORIGIN, createOptions());
      expect(rpId).toStrictEqual("example.com");
      expect(decode(clientDataJson)).toStrictEqual(
        `{"type":"webauthn.create","challenge":"${CHALLENGE_BASE64URL}","origin":"${ORIGIN}","crossOrigin":false}`,
      );
    });

    it("should accept an empty list of public key credential parameters, which includes ES256", () => {
      expect.assertions(1);
      const { rpId } = WebauthnClientService.prepareCreate(ORIGIN, createOptions({ pubKeyCredParams: [] }));
      expect(rpId).toStrictEqual("example.com");
    });

    it.each([
      ["the page does not accept ES256", { pubKeyCredParams: [{ type: "public-key", alg: -257 }] }],
      ["ES256 is only offered for another credential type", { pubKeyCredParams: [{ type: "other", alg: -7 }] }],
      [
        "the page asks for a roaming authenticator",
        { authenticatorSelection: { authenticatorAttachment: "cross-platform" } },
      ],
      ["the page gives a prf evalByCredential input, even empty", { extensions: { prf: { evalByCredential: {} } } }],
      ["the relying party id is not allowed for the origin", { rp: { id: "example.org", name: "Example" } }],
      ["the page requires a large blob", { extensions: { largeBlob: { support: "required" } } }],
      ["the page asks to read a large blob", { extensions: { largeBlob: { read: true } } }],
      ["the page asks to write a large blob", { extensions: { largeBlob: { write: { $bytes: "AQ" } } } }],
    ])("should step aside when %s", (_, data) => {
      expect.assertions(1);
      expect(() => WebauthnClientService.prepareCreate(ORIGIN, createOptions(data))).toThrow(PasskeyStepAsideError);
    });

    it("should accept a prf eval input", () => {
      expect.assertions(1);
      const options = createOptions({ extensions: { prf: { eval: { first: { $bytes: "AQ" } } } } });
      expect(WebauthnClientService.prepareCreate(ORIGIN, options).rpId).toStrictEqual("example.com");
    });

    it("should accept a preferred large blob, which passbolt answers without one", () => {
      expect.assertions(1);
      const options = createOptions({ extensions: { largeBlob: { support: "preferred" } } });
      expect(WebauthnClientService.prepareCreate(ORIGIN, options).rpId).toStrictEqual("example.com");
    });
  });

  describe("WebauthnClientService::prepareGet", () => {
    it("should return the relying party id and the client data of the get() call", () => {
      expect.assertions(2);
      const { rpId, clientDataJson } = WebauthnClientService.prepareGet(ORIGIN, requestOptions());
      expect(rpId).toStrictEqual("example.com");
      expect(decode(clientDataJson)).toStrictEqual(
        `{"type":"webauthn.get","challenge":"${CHALLENGE_BASE64URL}","origin":"${ORIGIN}","crossOrigin":false}`,
      );
    });

    it.each([
      ["the relying party id is not allowed for the origin", { rpId: "com" }],
      [
        "a prf evalByCredential key is not an allowed credential",
        { extensions: { prf: { evalByCredential: { AQ: { first: { $bytes: "AQ" } } } } } },
      ],
      [
        "a prf evalByCredential key is empty",
        { extensions: { prf: { evalByCredential: { "": { first: { $bytes: "AQ" } } } } } },
      ],
      [
        "a prf evalByCredential key is not base64url",
        { extensions: { prf: { evalByCredential: { "AAECAwQFBgcICQoLDA0OD+": { first: { $bytes: "AQ" } } } } } },
      ],
      [
        "a prf evalByCredential input comes without allowed credentials",
        {
          allowCredentials: [],
          extensions: { prf: { evalByCredential: { AAECAwQFBgcICQoLDA0ODw: { first: { $bytes: "AQ" } } } } },
        },
      ],
      ["the page gives a large blob support", { extensions: { largeBlob: { support: "preferred" } } }],
      ["the page asks to write a large blob", { extensions: { largeBlob: { write: { $bytes: "AQ" } } } }],
    ])("should step aside when %s", (_, data) => {
      expect.assertions(1);
      expect(() => WebauthnClientService.prepareGet(ORIGIN, requestOptions(data))).toThrow(PasskeyStepAsideError);
    });

    it.each([
      ["no allowed credentials", { allowCredentials: [] }],
      ["an empty prf evalByCredential input", { extensions: { prf: { evalByCredential: {} } } }],
      [
        "a prf evalByCredential input keyed by an allowed credential id",
        { extensions: { prf: { evalByCredential: { AAECAwQFBgcICQoLDA0ODw: { first: { $bytes: "AQ" } } } } } },
      ],
      ["a large blob read, which passbolt answers without a blob", { extensions: { largeBlob: { read: true } } }],
    ])("should accept %s", (_, data) => {
      expect.assertions(1);
      expect(WebauthnClientService.prepareGet(ORIGIN, requestOptions(data)).rpId).toStrictEqual("example.com");
    });

    it("should step aside from a prf evalByCredential input of a conditional get, even for an allowed credential", () => {
      expect.assertions(2);
      const options = requestOptions({
        extensions: { prf: { evalByCredential: { AAECAwQFBgcICQoLDA0ODw: { first: { $bytes: "AQ" } } } } },
      });
      expect(WebauthnClientService.prepareGet(ORIGIN, options, "optional").rpId).toStrictEqual("example.com");
      expect(() => WebauthnClientService.prepareGet(ORIGIN, options, "conditional")).toThrow(PasskeyStepAsideError);
    });
  });

  describe("WebauthnClientService::determineRpId", () => {
    it.each([
      ["the host when the page gives no relying party id", "https://www.example.com", undefined, "www.example.com"],
      ["the relying party id equal to the host", "https://www.example.com", "www.example.com", "www.example.com"],
      ["a registrable domain suffix of the host", "https://login.www.example.co.uk", "example.co.uk", "example.co.uk"],
      ["a host under a private public suffix", "https://foo.github.io", "foo.github.io", "foo.github.io"],
      ["localhost", "http://localhost:3000", undefined, "localhost"],
      ["a host with an underscore in a sub domain", "https://my_app.example.com", undefined, "my_app.example.com"],
      [
        "a suffix of a host whose own label cannot be stored",
        "https://-login.example.com",
        "example.com",
        "example.com",
      ],
    ])("should accept %s", (_, origin, requestedRpId, expectedRpId) => {
      expect.assertions(1);
      expect(WebauthnClientService.determineRpId(origin, requestedRpId)).toStrictEqual(expectedRpId);
    });

    it.each([
      ["an IPv4 host", "https://127.0.0.1", undefined],
      ["an IPv6 host", "https://[::1]", undefined],
      ["a public suffix", "https://www.example.co.uk", "co.uk"],
      ["a private public suffix", "https://foo.github.io", "github.io"],
      ["an id inside the public suffix of the host", "https://example.compute.amazonaws.com", "compute.amazonaws.com"],
      [
        "an id inside a private public suffix of the host",
        "https://bucket.s3.dualstack.us-east-1.amazonaws.com",
        "dualstack.us-east-1.amazonaws.com",
      ],
      ["another domain", "https://www.example.com", "example.org"],
      ["a suffix that is not a whole label", "https://www.example.com", "ample.com"],
      ["a sub domain of the host", "https://example.com", "www.example.com"],
      ["an id in upper case", "https://www.example.com", "Example.com"],
      ["an id with a trailing dot", "https://www.example.com", "example.com."],
      ["an empty id", "https://www.example.com", ""],
      ["a host with a trailing dot", "https://www.example.com.", undefined],
      ["a public suffix on a host with a trailing dot", "https://evil.com.", "com."],
      ["an empty id on a host with a trailing dot", "https://evil.com.", ""],
      [
        "an id above a wildcard public suffix, from a host with a label edged with a hyphen",
        "https://a-.evil.foo.kawasaki.jp",
        "kawasaki.jp",
      ],
      ["a host with a label starting with a hyphen", "https://-login.example.com", undefined],
      ["a host with a label longer than 63 characters", `https://${"a".repeat(64)}.example.com`, undefined],
    ])("should step aside from %s", (_, origin, requestedRpId) => {
      expect.assertions(1);
      expect(() => WebauthnClientService.determineRpId(origin, requestedRpId)).toThrow(PasskeyStepAsideError);
    });
  });

  describe("WebauthnClientService::getCreateExtensionResults", () => {
    it("should answer only the extensions the page asked for", async () => {
      expect.assertions(1);
      const options = createOptions({ extensions: undefined });
      await expect(WebauthnClientService.getCreateExtensionResults(options, null)).resolves.toStrictEqual({});
    });

    it("should answer credProps with a discoverable credential and prf as enabled", async () => {
      expect.assertions(1);
      const options = createOptions({ extensions: { credProps: true, prf: {} } });
      const prfKey = await EvaluatePasskeyPrfService.importSecret(new Uint8Array(32));
      await expect(WebauthnClientService.getCreateExtensionResults(options, prfKey)).resolves.toStrictEqual({
        credProps: { rk: true },
        prf: { enabled: true },
      });
    });

    it("should answer a preferred large blob as not supported", async () => {
      expect.assertions(1);
      const options = createOptions({ extensions: { largeBlob: { support: "preferred" } } });
      await expect(WebauthnClientService.getCreateExtensionResults(options, null)).resolves.toStrictEqual({
        largeBlob: { supported: false },
      });
    });
  });

  describe("WebauthnClientService::getGetExtensionResults", () => {
    it("should answer the prf extension with the results of the credential", async () => {
      expect.assertions(1);
      const options = requestOptions({ extensions: { prf: { eval: { first: { $bytes: "AQ" } } } } });
      const prfKey = await EvaluatePasskeyPrfService.importSecret(new Uint8Array(32));
      const results = await WebauthnClientService.getGetExtensionResults(options, Uint8Array.of(1), prfKey);
      expect(results).toStrictEqual({ prf: { results: { first: expect.stringMatching(/^[\w-]{43}$/) } } });
    });

    it("should answer the prf extension without results when the credential has no prf secret", async () => {
      expect.assertions(1);
      const options = requestOptions({ extensions: { prf: { eval: { first: { $bytes: "AQ" } } } } });
      await expect(
        WebauthnClientService.getGetExtensionResults(options, Uint8Array.of(1), null),
      ).resolves.toStrictEqual({ prf: {} });
    });

    it("should answer a large blob read without a blob", async () => {
      expect.assertions(1);
      const options = requestOptions({ extensions: { largeBlob: { read: true } } });
      await expect(
        WebauthnClientService.getGetExtensionResults(options, Uint8Array.of(1), null),
      ).resolves.toStrictEqual({ largeBlob: {} });
    });

    it.each([
      ["the page did not ask for prf", undefined, true],
      ["the page does not ask to read a large blob", { largeBlob: { read: false } }, false],
    ])("should answer no extension when %s", async (_, extensions, hasPrfKey) => {
      expect.assertions(1);
      const prfKey = hasPrfKey ? await EvaluatePasskeyPrfService.importSecret(new Uint8Array(32)) : null;
      const options = requestOptions({ extensions });
      await expect(
        WebauthnClientService.getGetExtensionResults(options, Uint8Array.of(1), prfKey),
      ).resolves.toStrictEqual({});
    });
  });

  describe("WebauthnClientService::buildRegistrationResponse", () => {
    it("should build the RegistrationResponseJSON of a passbolt credential", () => {
      expect.assertions(1);
      const credential = {
        credentialId: Uint8Array.of(1, 2, 3, 4),
        authenticatorData: Uint8Array.of(5),
        publicKey: Uint8Array.of(6),
        attestationObject: Uint8Array.of(7),
      };
      const response = WebauthnClientService.buildRegistrationResponse({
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

  describe("WebauthnClientService::buildAuthenticationResponse", () => {
    it("should build the AuthenticationResponseJSON of a passbolt credential", () => {
      expect.assertions(1);
      const response = WebauthnClientService.buildAuthenticationResponse({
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
