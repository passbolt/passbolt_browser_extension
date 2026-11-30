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

/** The most passkey requests a page can make within the window of the limit. */
const MAX_REQUESTS_PER_WINDOW = 5;

/** The window of the limit, in milliseconds. */
const RATE_LIMIT_WINDOW_MS = 1000;

/**
 * Limits how many passkey requests a page sends to the background, so a page cannot flood the user with passbolt
 * windows. Runs in the passkey bridge, one per document.
 */
class PasskeyBridgeRateLimitContentScriptService {
  constructor() {
    /**
     * When the latest accepted requests came, in milliseconds, at most MAX_REQUESTS_PER_WINDOW of them.
     * @type {Array<number>}
     */
    this.latestRequestTimes = [];
  }

  /**
   * Count a request, unless it is one too many for the window.
   * @returns {boolean} Whether the request is within the limit.
   */
  accept() {
    // Monotonic: with Date.now(), a system clock set back would refuse every request until it catches up.
    const now = performance.now();
    const isFull = this.latestRequestTimes.length === MAX_REQUESTS_PER_WINDOW;
    if (isFull && now - this.latestRequestTimes[0] < RATE_LIMIT_WINDOW_MS) {
      return false;
    }

    this.latestRequestTimes.push(now);
    if (this.latestRequestTimes.length > MAX_REQUESTS_PER_WINDOW) {
      this.latestRequestTimes.shift();
    }

    return true;
  }
}

export default PasskeyBridgeRateLimitContentScriptService;
