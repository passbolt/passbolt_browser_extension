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
import { PASSKEY_MAX_REQUEST_SIZE, PASSKEY_STEP_ASIDE_ANSWER } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyBridgeRequestEntity from "../../model/entity/passkey/passkeyBridgeRequestEntity";
import BuildApiClientOptionsService from "../../service/account/buildApiClientOptionsService";
import GetActiveAccountService from "../../service/account/getActiveAccountService";
import PasskeyBridgePortService from "../../service/passkey/passkeyBridgePortService";
import PasskeyRequestPolicyService from "../../service/passkey/passkeyRequestPolicyService";
import PendingPasskeyCreateService from "../../service/passkey/pendingPasskeyCreateService";
import VerifyPasskeyRequestSenderService from "../../service/passkey/verifyPasskeyRequestSenderService";

/**
 * The entry point of a passkey request in the background: passbolt answers the create requests it may serve, and steps
 * aside from the others.
 */
class PasskeyRequestController {
  /**
   * PasskeyRequestController constructor
   * @param {Port} port The runtime port the passkey bridge opened.
   */
  constructor(port) {
    this.port = port;
  }

  /**
   * Wrapper of exec function to answer the bridge on its port, then close it. Steps aside on any error.
   * @param {object} message The message the bridge sent, written by the page.
   * @returns {Promise<void>}
   */
  async _exec(message) {
    let answer;
    try {
      answer = await this.exec(message);
    } catch {
      // The error is not logged: it may carry data written by the page.
      console.debug("Passkey request not answered: passbolt steps aside.");
      answer = PASSKEY_STEP_ASIDE_ANSWER;
    }
    PasskeyBridgePortService.postAnswer(this.port, answer);
  }

  /**
   * Decide what to do with a passkey request. The tab, frame, document, origin and url are taken from the port sender
   * the browser gives, never from the message.
   * @param {object} message The message the bridge sent, written by the page.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  async exec(message) {
    const origin = VerifyPasskeyRequestSenderService.getVerifiedOrigin(this.port.sender);
    if (!origin) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    // The bridge limits the size as well, but a compromised renderer can post without the bridge.
    if ((JSON.stringify(message)?.length ?? 0) > PASSKEY_MAX_REQUEST_SIZE) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    const request = new PasskeyBridgeRequestEntity(message);
    // Throws when no account is configured: passbolt steps aside.
    const account = await GetActiveAccountService.get();
    const apiClientOptions = BuildApiClientOptionsService.buildFromAccount(account);
    const preparedRequest = await new PasskeyRequestPolicyService(account, apiClientOptions).prepare(origin, request);
    // The bridge may be gone meanwhile: the page cancelled the request or sent a newer one.
    if (!PasskeyBridgePortService.isOpen(this.port)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    return this.answer(request, preparedRequest);
  }

  /**
   * Answer a request passbolt may serve: a create request waits for the user in QuickAccess; passbolt steps aside from
   * get requests for now.
   * @param {PasskeyBridgeRequestEntity} request The request of the page.
   * @param {{options: PasskeyCredentialCreationOptionsEntity|PasskeyCredentialRequestOptionsEntity, rpId: string, clientDataJson: Uint8Array}} preparedRequest
   *   The request as the policy prepared it.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  async answer(request, preparedRequest) {
    if (request.requestType !== "create") {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    return PendingPasskeyCreateService.waitForUser(this.port, preparedRequest);
  }
}

export default PasskeyRequestController;
