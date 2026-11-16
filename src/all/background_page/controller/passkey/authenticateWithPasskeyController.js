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
import { assertUuid } from "passbolt-styleguide/src/shared/utils/assertions";
import { PASSKEY_ACTION, PASSKEY_ERROR_NAME } from "../../../common/passkey/passkeyBridgeProtocol";
import DecryptPasskeySecretService from "../../service/passkey/decryptPasskeySecretService";
import PasskeyAuthenticatorService from "../../service/passkey/passkeyAuthenticatorService";
import PasskeyUserVerificationService from "../../service/passkey/passkeyUserVerificationService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import ValidatePasskeySecretService from "../../service/passkey/validatePasskeySecretService";
import WebauthnClientService from "../../service/passkey/webauthnClientService";
import { PASSKEY_CEREMONY_GET } from "passbolt-styleguide/src/shared/constants/passkey.const";

/**
 * Sign the site in with the passkey the user picked in QuickAccess or the in-form menu, and answer the site.
 */
class AuthenticateWithPasskeyController {
  /**
   * @param {Worker} worker The QuickAccess or in-form menu worker.
   * @param {string} requestId uuid
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {AccountEntity} account The user account.
   */
  constructor(worker, requestId, apiClientOptions, account) {
    this.worker = worker;
    this.requestId = requestId;
    this.passkeyUserVerificationService = new PasskeyUserVerificationService(account, apiClientOptions);
    this.decryptPasskeySecretService = new DecryptPasskeySecretService(account, apiClientOptions);
  }

  /**
   * Controller executor.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {string} resourceId The id of the passkey resource the user picked.
   * @returns {Promise<void>}
   */
  async _exec(pendingRequestId, resourceId) {
    try {
      await this.exec(pendingRequestId, resourceId);
      this.worker.port.emit(this.requestId, "SUCCESS");
    } catch (error) {
      console.error(error);
      this.worker.port.emit(this.requestId, "ERROR", error);
    }
  }

  /**
   * Sign in with the picked passkey and answer the site: the authentication response, NotAllowedError when the sign-in
   * fails. When the user cancels the passphrase prompt, the request keeps waiting for another choice.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {string} resourceId The id of the passkey resource the user picked.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending, the passkey is not one it offered, or the passkey could not
   *   sign.
   */
  async exec(pendingRequestId, resourceId) {
    assertUuid(pendingRequestId);
    assertUuid(resourceId);
    const { preparedRequest, passkeys } = PendingPasskeyRequestService.get(pendingRequestId);
    const passkey = passkeys.getFirstById(resourceId);
    if (!passkey) {
      throw new Error("The passkey is not one the request offered.");
    }
    try {
      const credential = await this.authenticate(pendingRequestId, preparedRequest, passkey);
      PendingPasskeyRequestService.settle(pendingRequestId, {
        success: true,
        result: { action: PASSKEY_ACTION.ANSWER, credential },
      });
    } catch (error) {
      // QuickAccess reports the cancel as a plain {name, message} object over the port.
      if (error?.name === "UserAbortsOperationError") {
        throw error;
      }
      PendingPasskeyRequestService.settle(pendingRequestId, {
        success: false,
        result: { name: PASSKEY_ERROR_NAME.NOT_ALLOWED },
      });
      throw error;
    }
  }

  /**
   * Build the assertion. The user's pick is the user presence the authenticator data reports, so nothing
   * here runs before it. The secret is checked against the metadata the user picked from before anything is signed.
   * @param {string} pendingRequestId The id of the pending request the user picks for.
   * @param {{options: PasskeyCredentialRequestOptionsEntity, rpId: string, clientDataJson: Uint8Array}} preparedRequest
   *   The prepared request.
   * @param {ResourceEntity} passkey The passkey resource the user picked.
   * @returns {Promise<object>} The AuthenticationResponseJSON.
   * @throws {Error} If the page ended the request while the user entered the passphrase.
   * @private
   */
  async authenticate(pendingRequestId, { options, rpId, clientDataJson }, passkey) {
    const { passphrase, userVerified } = await this.passkeyUserVerificationService.getPassphrase(
      this.worker,
      options.userVerification,
      rpId,
      PASSKEY_CEREMONY_GET,
    );
    // The page may have ended the request while the user entered the passphrase: nothing is signed for it.
    PendingPasskeyRequestService.get(pendingRequestId);
    const secret = await this.decryptPasskeySecretService.findAndDecrypt(passkey.id, passphrase);
    const { credentialId, userHandle, privateKey, prfKey } = await ValidatePasskeySecretService.validate(
      secret,
      passkey.metadata,
      rpId,
    );
    const assertion = await PasskeyAuthenticatorService.getAssertion({
      rpId,
      clientDataJson,
      userVerified,
      privateKey,
    });
    const clientExtensionResults = await WebauthnClientService.getGetExtensionResults(options, credentialId, prfKey);
    return WebauthnClientService.buildAuthenticationResponse({
      credentialId,
      userHandle,
      clientDataJson,
      assertion,
      clientExtensionResults,
    });
  }
}

export default AuthenticateWithPasskeyController;
