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
import Base64UrlConvert from "../../../common/format/base64UrlConvert";

/**
 * Builds the client data of a WebAuthn ceremony (WebAuthn 5.8.1.1).
 */
class ClientDataBuilder {
  /**
   * Build the client data JSON. Passbolt only serves top documents: crossOrigin is false and topOrigin absent.
   * JSON.stringify keeps the key order WebAuthn requires and escapes these values as it does.
   * @param {string} type "webauthn.create" or "webauthn.get".
   * @param {Uint8Array} challenge The challenge of the page.
   * @param {string} origin The origin of the calling document.
   * @returns {Uint8Array} The UTF-8 bytes.
   */
  static build(type, challenge, origin) {
    const clientData = { type, challenge: Base64UrlConvert.toBase64Url(challenge), origin, crossOrigin: false };
    return new TextEncoder().encode(JSON.stringify(clientData));
  }
}

export default ClientDataBuilder;
