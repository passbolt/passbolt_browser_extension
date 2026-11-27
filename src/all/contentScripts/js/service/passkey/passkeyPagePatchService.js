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
import { PASSKEY_PATCH_GUARD_KEY } from "../../../../common/passkey/passkeyBridgeProtocol";
import PasskeyPageCeremonyService from "./passkeyPageCeremonyService";
import PasskeyPageChannelService from "./passkeyPageChannelService";

/**
 * The passkey patch. Runs in the page MAIN world at document_start, in the top frame (see
 * PasskeyContentScriptRegistrationService).
 * It only plugs passbolt into navigator.credentials: the ceremony service it is given handles every call.
 */
class PasskeyPagePatchService {
  /**
   * Wrap the browser's create and get of navigator.credentials, once per page.
   */
  static install() {
    if (typeof CredentialsContainer === "undefined") {
      return;
    }
    // The prototype, not the instance: WebKit can hand the page a fresh navigator.credentials, dropping a patch on it.
    const prototype = CredentialsContainer.prototype;
    /*
     * Open tabs get the passkey scripts again when they are registered anew (extension update or reload, Safari and
     * Firefox on their own too). The first patch stays in charge, and keeps talking to whichever bridge is alive.
     */
    const guard = Symbol.for(PASSKEY_PATCH_GUARD_KEY);

    if (Object.hasOwn(prototype, guard)) {
      return;
    }
    Object.defineProperty(prototype, guard, { value: true });

    const channelService = new PasskeyPageChannelService();
    channelService.listenForChannel();
    const ceremonyService = new PasskeyPageCeremonyService(channelService);

    prototype.create = PasskeyPagePatchService.wrap(prototype.create, "create", ceremonyService);
    prototype.get = PasskeyPagePatchService.wrap(prototype.get, "get", ceremonyService);
  }

  /**
   * Wrap the browser's create or get: the wrapper hands the call to the ceremony service, with the browser's own
   * function and the container the page called it on.
   * @param {Function} original The browser's own create or get.
   * @param {string} requestType "create" or "get"
   * @param {PasskeyPageCeremonyService} ceremonyService The service handling the calls.
   * @returns {Function}
   * @private
   */
  static wrap(original, requestType, ceremonyService) {
    return function (options) {
      return ceremonyService.handle(requestType, original, this, options);
    };
  }
}

export default PasskeyPagePatchService;
