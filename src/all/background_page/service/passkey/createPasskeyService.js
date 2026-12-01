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
import { PASSKEY_ACTION, PASSKEY_ERROR_NAME } from "../../../common/passkey/passkeyBridgeProtocol";
import PasskeyCredentialExcludedError from "../../error/passkeyCredentialExcludedError";
import PasskeyNotRegisteredError from "../../error/passkeyNotRegisteredError";
import CreatePasskeyResourceService from "./createPasskeyResourceService";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";

/**
 * Registers a passkey for the site once the user chose to save it in QuickAccess, and answers the site.
 */
class CreatePasskeyService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   * @param {ProgressService} progressService The progress service.
   */
  constructor(account, apiClientOptions, progressService) {
    this.createPasskeyResourceService = new CreatePasskeyResourceService(account, apiClientOptions, progressService);
  }

  /**
   * Create the passkey and answer the site: the registration response, InvalidStateError on an excluded credential,
   * NotAllowedError when the passkey may be saved but not returned. Other errors leave the request waiting for another
   * choice.
   * @param {string} pendingRequestId The request id QuickAccess was opened with.
   * @param {boolean} userVerified Whether the user entered the passphrase.
   * @param {string} passphrase The user passphrase.
   * @param {string} name The name the user chose for the passkey, possibly empty.
   * @returns {Promise<void>}
   * @throws {Error} If the request is no longer pending or the passkey could not be created.
   */
  async create(pendingRequestId, userVerified, passphrase, name) {
    const { preparedRequest } = PendingPasskeyRequestService.get(pendingRequestId);
    try {
      await this.createPasskeyResourceService.assertNotExcluded(preparedRequest, passphrase);
      const credential = await this.createPasskeyResourceService.create(
        preparedRequest,
        userVerified,
        passphrase,
        name,
      );
      PendingPasskeyRequestService.settle(pendingRequestId, {
        success: true,
        result: { action: PASSKEY_ACTION.ANSWER, credential },
      });
    } catch (error) {
      if (error instanceof PasskeyCredentialExcludedError) {
        PendingPasskeyRequestService.settle(pendingRequestId, {
          success: false,
          result: { name: PASSKEY_ERROR_NAME.INVALID_STATE },
        });
      } else if (error instanceof PasskeyNotRegisteredError) {
        PendingPasskeyRequestService.settle(pendingRequestId, {
          success: false,
          result: { name: PASSKEY_ERROR_NAME.NOT_ALLOWED },
        });
      }
      throw error;
    }
  }
}

export default CreatePasskeyService;
