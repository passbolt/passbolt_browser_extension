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
import PasskeyPageCredentialService from "./passkeyPageCredentialService";
import {
  defaultAuthenticationResponseJson,
  defaultRegistrationResponseJson,
  defineWebauthnInterfaces,
  deleteWebauthnInterfaces,
} from "./passkeyPagePatchService.test.data";

describe("PasskeyPageCredentialService", () => {
  beforeEach(() => {
    defineWebauthnInterfaces();
  });

  afterEach(() => {
    deleteWebauthnInterfaces();
  });

  /**
   * The bytes of an ArrayBuffer, to compare it.
   * @param {ArrayBuffer} buffer The buffer.
   * @returns {Array<number>}
   */
  const bytesOf = (buffer) => Array.from(new Uint8Array(buffer));

  describe("PasskeyPageCredentialService::fromRegistrationJson", () => {
    it("should build a credential the page recognises as a PublicKeyCredential", () => {
      expect.assertions(3);
      const credential = PasskeyPageCredentialService.fromRegistrationJson(defaultRegistrationResponseJson());
      expect(credential).toBeInstanceOf(PublicKeyCredential);
      expect(credential.response).toBeInstanceOf(AuthenticatorAttestationResponse);
      expect(credential.response).toBeInstanceOf(AuthenticatorResponse);
    });

    it("should give the credential's values, bytes as ArrayBuffers", () => {
      expect.assertions(7);
      const credential = PasskeyPageCredentialService.fromRegistrationJson(defaultRegistrationResponseJson());
      expect(credential.id).toStrictEqual("AAECAwQFBgcICQoLDA0ODw");
      expect(credential.rawId).toBeInstanceOf(ArrayBuffer);
      expect(bytesOf(credential.rawId)).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
      expect(credential.type).toStrictEqual("public-key");
      expect(credential.authenticatorAttachment).toStrictEqual("platform");
      expect(new TextDecoder().decode(credential.response.clientDataJSON)).toStrictEqual('{"type":"webauthn.create"}');
      expect(credential.response.attestationObject).toBeInstanceOf(ArrayBuffer);
    });

    it("should answer the methods of an attestation response", () => {
      expect.assertions(4);
      const { response } = PasskeyPageCredentialService.fromRegistrationJson(defaultRegistrationResponseJson());
      expect(response.getTransports()).toStrictEqual(["internal", "hybrid"]);
      expect(response.getPublicKeyAlgorithm()).toStrictEqual(-7);
      expect(response.getPublicKey()).toBeInstanceOf(ArrayBuffer);
      expect(response.getAuthenticatorData()).toBeInstanceOf(ArrayBuffer);
    });

    it("should give a copy of the registration as JSON", () => {
      expect.assertions(2);
      const registration = defaultRegistrationResponseJson();
      const json = PasskeyPageCredentialService.fromRegistrationJson(registration).toJSON();
      expect(json).toStrictEqual(defaultRegistrationResponseJson());
      expect(json).not.toBe(registration);
    });

    it("should give the prf results as ArrayBuffers", () => {
      expect.assertions(3);
      const credential = PasskeyPageCredentialService.fromRegistrationJson(
        defaultRegistrationResponseJson({
          clientExtensionResults: { prf: { enabled: true, results: { first: "AAEC", second: "AwQF" } } },
        }),
      );
      const { prf } = credential.getClientExtensionResults();
      expect(prf.enabled).toBe(true);
      expect(bytesOf(prf.results.first)).toStrictEqual([0, 1, 2]);
      expect(bytesOf(prf.results.second)).toStrictEqual([3, 4, 5]);
    });

    it("should list the attributes, not the methods, as the browser does", () => {
      expect.assertions(1);
      const credential = PasskeyPageCredentialService.fromRegistrationJson(defaultRegistrationResponseJson());
      expect(Object.keys(credential)).toStrictEqual(["id", "rawId", "type", "authenticatorAttachment", "response"]);
    });

    it("should let the page replace a method, as the browser's credential does", () => {
      expect.assertions(2);
      const credential = PasskeyPageCredentialService.fromRegistrationJson(defaultRegistrationResponseJson());
      const toJSON = () => ({ replaced: true });
      credential.toJSON = toJSON;
      credential.response.getTransports = () => [];
      expect(credential.toJSON).toBe(toJSON);
      expect(credential.response.getTransports()).toStrictEqual([]);
    });
  });

  describe("PasskeyPageCredentialService::fromAuthenticationJson", () => {
    it("should build a credential the page recognises as a PublicKeyCredential", () => {
      expect.assertions(3);
      const credential = PasskeyPageCredentialService.fromAuthenticationJson(defaultAuthenticationResponseJson());
      expect(credential).toBeInstanceOf(PublicKeyCredential);
      expect(credential.response).toBeInstanceOf(AuthenticatorAssertionResponse);
      expect(credential.response).toBeInstanceOf(AuthenticatorResponse);
    });

    it("should give the credential's and the assertion's values, bytes as ArrayBuffers", () => {
      expect.assertions(6);
      const credential = PasskeyPageCredentialService.fromAuthenticationJson(defaultAuthenticationResponseJson());
      expect(credential.id).toStrictEqual("AAECAwQFBgcICQoLDA0ODw");
      expect(bytesOf(credential.rawId)).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
      expect(new TextDecoder().decode(credential.response.clientDataJSON)).toStrictEqual('{"type":"webauthn.get"}');
      expect(credential.response.authenticatorData).toBeInstanceOf(ArrayBuffer);
      expect(credential.response.signature).toBeInstanceOf(ArrayBuffer);
      expect(bytesOf(credential.response.userHandle)).toStrictEqual([1, 2, 3]);
    });

    it("should give the prf results as ArrayBuffers and a copy of the assertion as JSON", () => {
      expect.assertions(2);
      const authentication = defaultAuthenticationResponseJson({
        clientExtensionResults: { prf: { results: { first: "AAEC" } } },
      });
      const credential = PasskeyPageCredentialService.fromAuthenticationJson(authentication);
      expect(bytesOf(credential.getClientExtensionResults().prf.results.first)).toStrictEqual([0, 1, 2]);
      expect(credential.toJSON()).toStrictEqual(authentication);
    });
  });
});
