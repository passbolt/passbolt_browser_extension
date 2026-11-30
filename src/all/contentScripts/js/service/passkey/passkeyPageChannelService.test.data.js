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
import { defaultPasskeyGetOptions } from "./passkeyPagePatchService.test.data";

/**
 * A request as the ceremony service sends it.
 * @param {object} [data] Fields to override.
 * @returns {object}
 */
export const defaultRequest = (data = {}) => ({
  requestType: "get",
  mediation: undefined,
  publicKey: defaultPasskeyGetOptions().publicKey,
  ...data,
});

/**
 * How a request to passbolt ended, as the channel service resolves it.
 * @param {string} outcome The outcome.
 * @param {object} [data] Fields to override.
 * @returns {object}
 */
export const requestOutcome = (outcome, data = {}) => ({
  outcome,
  credential: null,
  errorName: null,
  taken: false,
  answerDeadline: null,
  ...data,
});
