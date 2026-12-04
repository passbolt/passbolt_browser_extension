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
 * Truncates texts on a grapheme cluster boundary, so no character loses its accents or emoji parts.
 */
class TextTruncate {
  /**
   * Truncate a text to a number of code points, on a grapheme cluster boundary.
   * @param {string} text The text.
   * @param {number} maxCodePoints The most code points kept.
   * @returns {string}
   */
  static truncate(text, maxCodePoints) {
    if (Array.from(text).length <= maxCodePoints) {
      return text;
    }

    let truncated = "";
    let codePointsCount = 0;
    for (const { segment } of new Intl.Segmenter().segment(text)) {
      codePointsCount += Array.from(segment).length;
      if (codePointsCount > maxCodePoints) {
        break;
      }
      truncated += segment;
    }
    return truncated;
  }
}

export default TextTruncate;
