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
import GetActiveAccountService from "../../service/account/getActiveAccountService";
import PasskeyBridgePortService from "../../service/passkey/passkeyBridgePortService";
import VerifyPasskeyRequestSenderService from "../../service/passkey/verifyPasskeyRequestSenderService";
import hasUrlSameOrigin from "../../utils/url/hasSameOriginUrl";

/**
 * The entry point of a passkey request in the background. The WebAuthn implementation starts here: for now passbolt
 * always steps aside and lets the browser answer.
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
    const account = await GetActiveAccountService.get();
    // Passbolt never answers on its own instance.
    if (hasUrlSameOrigin(origin, account.domain)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    // The bridge may be gone meanwhile: the page cancelled the request or sent a newer one.
    if (!PasskeyBridgePortService.isOpen(this.port)) {
      return PASSKEY_STEP_ASIDE_ANSWER;
    }
    return this.answer(origin, request);
  }

  /**
   * Answer a request passbolt may answer. For now passbolt always steps aside and lets the browser answer.
   * The contents of publicKey are not validated yet: the WebAuthn step must validate them with dedicated entities,
   * and never merge them into another object with Object.assign.
   * @param {string} origin The origin verified from the port sender.
   * @param {PasskeyBridgeRequestEntity} request The validated claims of the page.
   * @returns {Promise<{success: boolean, result: object}>} The answer for the hook.
   */
  // eslint-disable-next-line no-unused-vars
  async answer(origin, request) {
    return PASSKEY_STEP_ASIDE_ANSWER;
  }
}

export default PasskeyRequestController;
