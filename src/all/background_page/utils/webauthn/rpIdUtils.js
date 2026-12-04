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
import { getPublicSuffix, parse } from "tldts";
import { isValidPasskeyRpId } from "passbolt-styleguide/src/shared/utils/passkeyRpIdUtils";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";

const PUBLIC_SUFFIX_OPTIONS = { allowPrivateDomains: true };

/**
 * The relying party id of a WebAuthn request.
 */
class RpIdUtils {
  /**
   * Determine the rp id (WebAuthn 5.1.3 step 8, 5.1.4.1 step 7): the origin host, or the requested id when it is the
   * host or a registrable domain suffix of it, the private section of the Public Suffix List included.
   * @param {string} origin The origin of the calling document.
   * @param {string} [requestedRpId] The relying party id the page asked for.
   * @returns {string}
   * @throws {PasskeyStepAsideError} If the host is an IP address or ends with a dot, the id is not allowed for the
   *   origin (the browser may still accept it through related origins), or the id is not a domain name a passkey
   *   resource can store.
   */
  static determine(origin, requestedRpId) {
    const host = new URL(origin).hostname;
    if (parse(host).isIp) {
      throw new PasskeyStepAsideError("The origin host is an IP address.");
    }

    // tldts drops a trailing dot, so a public suffix written with one would pass for a registrable domain.
    if (host.endsWith(".")) {
      throw new PasskeyStepAsideError("The origin host ends with a dot.");
    }

    const rpId = requestedRpId ?? host;
    if (rpId !== host) {
      // Not validated again: tldts gives no public suffix for a hyphen-edged label the URL parser accepted.
      const isRegistrableSuffix =
        host.endsWith(`.${rpId}`) &&
        getPublicSuffix(rpId, PUBLIC_SUFFIX_OPTIONS) !== rpId &&
        !`.${getPublicSuffix(host, { ...PUBLIC_SUFFIX_OPTIONS, validateHostname: false })}`.endsWith(`.${rpId}`);
      if (!isRegistrableSuffix) {
        throw new PasskeyStepAsideError("The relying party id is not a registrable domain suffix of the origin host.");
      }
    }

    if (!isValidPasskeyRpId(rpId)) {
      throw new PasskeyStepAsideError("The relying party id is not a domain name a passkey resource can store.");
    }
    return rpId;
  }
}

export default RpIdUtils;
