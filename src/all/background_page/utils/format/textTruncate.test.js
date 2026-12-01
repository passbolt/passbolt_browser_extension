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
import TextTruncate from "./textTruncate";

describe("TextTruncate", () => {
  describe("::truncate", () => {
    it("should keep a text of the given number of code points or less", () => {
      expect.assertions(1);
      const text = "\u{1F511}".repeat(255);
      expect(TextTruncate.truncate(text, 255)).toStrictEqual(text);
    });

    it("should truncate a longer text to the given number of code points, without splitting a surrogate pair", () => {
      expect.assertions(1);
      const text = `a${"\u{1F511}".repeat(255)}`;
      expect(TextTruncate.truncate(text, 255)).toStrictEqual(`a${"\u{1F511}".repeat(254)}`);
    });

    it("should not split a grapheme cluster made of several code points", () => {
      expect.assertions(1);
      // "e" followed by a combining acute accent: two code points, one grapheme cluster.
      const text = `${"a".repeat(254)}é`;
      expect(TextTruncate.truncate(text, 255)).toStrictEqual("a".repeat(254));
    });
  });
});
