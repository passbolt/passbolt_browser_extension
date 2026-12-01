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
import BuildApiClientOptionsService from "../account/buildApiClientOptionsService";
import GetActiveAccountService from "../account/getActiveAccountService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PreparePasskeyRequestService from "./preparePasskeyRequestService";

/**
 * Prepares a passkey request of a page for the user: the request the policy prepared from the page's origin and, for a
 * get request, the passkeys the site accepts.
 */
class PreparePendingPasskeyRequestService {
  /**
   * Prepare a passkey request for the user, with the active account.
   * @param {string} origin The origin of the page, taken from the bridge port's sender.
   * @param {PasskeyBridgeRequestEntity} request The request of the page.
   * @returns {Promise<{requestType: string, preparedRequest: object, passkeys?: ResourcesCollection}|null>} The request
   *   to wait for the user on; null when the user holds no passkey the site accepts.
   * @throws {Error} If no account is configured, the policy refuses the request, or the passkeys need the passphrase.
   */
  async prepare(origin, request) {
    const account = await GetActiveAccountService.get();
    const apiClientOptions = BuildApiClientOptionsService.buildFromAccount(account);
    const preparedRequest = await new PreparePasskeyRequestService(account, apiClientOptions).prepare(origin, request);
    if (request.requestType === "create") {
      return { requestType: "create", preparedRequest };
    }

    // Never prompts: without the remembered passphrase, a cold cache throws and passbolt steps aside.
    const passkeys = await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId(
      preparedRequest.rpId,
      preparedRequest.options.allowCredentialIds,
    );

    return passkeys.length > 0 ? { requestType: "get", preparedRequest, passkeys } : null;
  }
}

export default PreparePendingPasskeyRequestService;
