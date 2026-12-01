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
import PasskeyBridgePortService from "../../service/passkey/passkeyBridgePortService";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import PreparePendingPasskeyRequestService from "../../service/passkey/preparePendingPasskeyRequestService";
import VerifyPasskeyRequestSenderService from "../../service/passkey/verifyPasskeyRequestSenderService";

/**
 * The entry point of a passkey request in the background: passbolt answers the requests it may serve, and steps aside
 * from the others.
 */
class PasskeyRequestController {
  /**
   * PasskeyRequestController constructor
   * @param {Port} port The runtime port the passkey bridge opened.
   */
  constructor(port) {
    this.port = port;
    this.preparePendingPasskeyRequestService = new PreparePendingPasskeyRequestService();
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
   * Check the request, then make it wait for the user: held until the user picks a passkey when conditional, in
   * QuickAccess otherwise. Passbolt steps aside from the requests it does not serve.
   * @param {object} message The message the bridge sent, written by the page.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the bridge.
   */
  async exec(message) {
    // The origin comes from the port sender, never from the message.
    const origin = VerifyPasskeyRequestSenderService.getVerifiedOrigin(this.port.sender);
    if (!origin) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }

    // The bridge limits the size as well, but a compromised renderer can post without the bridge.
    if ((JSON.stringify(message)?.length ?? 0) > PASSKEY_MAX_REQUEST_SIZE) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }

    const request = new PasskeyBridgeRequestEntity(message);
    const pendingRequest = await this.preparePendingPasskeyRequestService.prepare(origin, request);
    // The bridge may be gone meanwhile: the page cancelled the request or sent a newer one.
    if (!pendingRequest || !PasskeyBridgePortService.isOpen(this.port)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }

    return request.mediation === "conditional"
      ? PendingPasskeyRequestService.hold(this.port, pendingRequest)
      : PendingPasskeyRequestService.waitForUser(this.port, pendingRequest);
  }
}

export default PasskeyRequestController;
