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
import GetPasskeyVerificationPreferenceController from "../controller/passkey/getPasskeyVerificationPreferenceController";
import UpdatePasskeyVerificationPreferenceController from "../controller/passkey/updatePasskeyVerificationPreferenceController";

/**
 * Listens the passkey verification preference events
 * @param {Worker} worker
 * @param {ApiClientOptions} apiClientOptions the api client options
 * @param {AccountEntity} account the account of the user
 */
const listen = function (worker, apiClientOptions, account) {
  /**
   * Get the user's passkey verification preference.
   *
   * @listens passbolt.passkey.get-verification-preference
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.passkey.get-verification-preference", async (requestId) => {
    const controller = new GetPasskeyVerificationPreferenceController(worker, requestId, apiClientOptions, account);
    await controller._exec();
  });

  /**
   * Update the user's passkey verification preference.
   *
   * @listens passbolt.passkey.update-verification-preference
   * @param requestId {uuid} The request identifier
   * @param preferenceDto {Object} The preference dto
   */
  worker.port.on("passbolt.passkey.update-verification-preference", async (requestId, preferenceDto) => {
    const controller = new UpdatePasskeyVerificationPreferenceController(worker, requestId, apiClientOptions, account);
    await controller._exec(preferenceDto);
  });
};

export const PasskeyVerificationPreferenceEvents = { listen };
