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
/** The hosts where plain http is accepted, as browsers treat them as secure contexts. */
const LOOPBACK_HOSTNAMES = ["localhost", "127.0.0.1"];

/**
 * Checks, from what the browser says about the sender of a passkey bridge port, that passbolt may answer the request.
 * Nothing the bridge's message claims is used here.
 */
class VerifyPasskeyRequestSenderService {
  /**
   * Get the origin passbolt may answer a passkey request for: the one the browser gives for the document and its url,
   * when it is a secure origin of an active top document. Sub frames are refused.
   * @param {chrome.runtime.MessageSender} sender The sender of the passkey bridge port.
   * @returns {string|null} The verified origin, or null when passbolt must not answer.
   */
  static getVerifiedOrigin(sender) {
    if (!VerifyPasskeyRequestSenderService.isActiveTopDocument(sender)) {
      return null;
    }
    try {
      const url = new URL(sender.url);
      // Also refuses a missing or opaque ("null") origin, as in a sandboxed document: no url has those.
      if (url.origin !== sender.origin) {
        return null;
      }
      const isSecure =
        url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK_HOSTNAMES.includes(url.hostname));
      return isSecure ? sender.origin : null;
    } catch {
      return null;
    }
  }

  /**
   * Whether the sender is the top frame of a tab, in a document the user can see. Only Chrome tells the document lifecycle,
   * and prerendered pages run content scripts too.
   * @param {chrome.runtime.MessageSender} sender The sender of the passkey bridge port.
   * @returns {boolean}
   */
  static isActiveTopDocument(sender) {
    return (
      Number.isInteger(sender?.tab?.id) && sender.frameId === 0 && (sender.documentLifecycle ?? "active") === "active"
    );
  }
}

export default VerifyPasskeyRequestSenderService;
