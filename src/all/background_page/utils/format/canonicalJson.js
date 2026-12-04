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

/**
 * The class that deals with the canonical JSON text of a dto.
 */
class CanonicalJsonUtils {
  /**
   * Return a dto as a canonical JSON text: the object keys are sorted recursively, so the text does not depend on the
   * order of the properties. Use it to sign and verify a dto stored as an object in the browser storage, which does
   * not keep the order of the object keys (Chrome returns them sorted). Arrays keep their order.
   * @param {object|Array} dto The dto, plain JSON data as returned by toDto or read from the browser storage
   * @returns {string}
   */
  static stringify(dto) {
    return JSON.stringify(CanonicalJsonUtils._sortKeysDeep(dto));
  }

  /**
   * Return a copy of the value with the object keys sorted recursively and arrays keep their order.
   *
   * Caveats:
   * - Integer-like keys ("2", "10") are always listed first in ascending numeric order by the JS engine, whatever the
   *   insertion order, so the output is deterministic but not strictly lexical (e.g. {"2":..,"10":..,"a":..}).
   * - Only own enumerable keys are kept: a non-plain object such as a Date becomes {}. Pass plain JSON data only.
   * @param {*} value The value
   * @returns {*}
   * @private
   */
  static _sortKeysDeep(value) {
    if (Array.isArray(value)) {
      return value.map((item) => CanonicalJsonUtils._sortKeysDeep(item));
    }
    if (value !== null && typeof value === "object") {
      return Object.keys(value)
        .sort()
        .reduce((sorted, key) => {
          sorted[key] = CanonicalJsonUtils._sortKeysDeep(value[key]);
          return sorted;
        }, Object.create(null));
    }
    return value;
  }
}

export default CanonicalJsonUtils;
