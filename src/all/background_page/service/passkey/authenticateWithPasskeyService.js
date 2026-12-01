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
import { PASSKEY_CEREMONY_GET } from "passbolt-styleguide/src/shared/constants/passkey.const";
import { PASSKEY_ACTION } from "../../../common/passkey/passkeyBridgeProtocol";
import DecryptPasskeySecretService from "./decryptPasskeySecretService";
import PasskeyAuthenticatorService from "./passkeyAuthenticatorService";
import PasskeyUserVerificationService from "./passkeyUserVerificationService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import ValidatePasskeySecretService from "./validatePasskeySecretService";
import ImportPasskeyKeysService from "../crypto/importPasskeyKeysService";
import WebauthnClientService from "./webauthnClientService";
import PublicKeyCredentialJsonBuilder from "../../utils/webauthn/publicKeyCredentialJsonBuilder";

/**
 * Signs the site in with the passkey the user picked in QuickAccess or the in-form menu, and answers the site.
 */
class AuthenticateWithPasskeyService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.passkeyUserVerificationService = new PasskeyUserVerificationService(account, apiClientOptions);
    this.decryptPasskeySecretService = new DecryptPasskeySecretService(account, apiClientOptions);
  }

  /**
   * Sign in with the picked passkey and answer the site with the authentication response. On any failure, the request
   * keeps waiting for another choice.
   * @param {Worker} worker The QuickAccess or in-form menu worker, which asks the passphrase.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {string} resourceId The id of the passkey resource the user picked.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending, the passkey is not one it offered, or the passkey could not
   *   sign.
   */
  async authenticate(worker, pendingRequestId, resourceId) {
    const { preparedRequest, passkeys } = PendingPasskeyRequestService.get(pendingRequestId);
    const passkey = passkeys.getFirstById(resourceId);
    if (!passkey) {
      throw new Error("The passkey is not one the request offered.");
    }

    const credential = await this.sign(worker, pendingRequestId, preparedRequest, passkey);
    PendingPasskeyRequestService.settle(pendingRequestId, {
      success: true,
      result: { action: PASSKEY_ACTION.ANSWER, credential },
    });
  }

  /**
   * Verify the user, decrypt the passkey secret and check it against the picked metadata, then sign.
   * @param {Worker} worker The worker which asks the passphrase.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {{options: PasskeyCredentialRequestOptionsEntity, rpId: string, clientDataJson: Uint8Array}} preparedRequest
   *   The prepared request.
   * @param {ResourceEntity} passkey The passkey resource the user picked.
   * @returns {Promise<object>} The AuthenticationResponseJSON.
   * @throws {Error} If the page ended the request while the user entered the passphrase.
   * @private
   */
  async sign(worker, pendingRequestId, { options, rpId, clientDataJson }, passkey) {
    const { passphrase, userVerified } = await this.passkeyUserVerificationService.getPassphrase(
      worker,
      options.userVerification,
      rpId,
      PASSKEY_CEREMONY_GET,
    );
    PendingPasskeyRequestService.assertPending(pendingRequestId);

    const secret = await this.decryptPasskeySecretService.findAndDecrypt(passkey.id, passphrase);
    const { credentialId, userHandle } = ValidatePasskeySecretService.validate(secret, passkey.metadata, rpId);
    const { privateKey, prfKey } = await ImportPasskeyKeysService.importKeys(secret);
    const assertion = await PasskeyAuthenticatorService.getAssertion({
      rpId,
      clientDataJson,
      userVerified,
      privateKey,
    });
    const clientExtensionResults = await WebauthnClientService.getGetExtensionResults(options, credentialId, prfKey);

    return PublicKeyCredentialJsonBuilder.buildAuthenticationResponse({
      credentialId,
      userHandle,
      clientDataJson,
      assertion,
      clientExtensionResults,
    });
  }
}

export default AuthenticateWithPasskeyService;
