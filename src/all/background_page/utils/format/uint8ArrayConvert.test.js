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
import Uint8ArrayConvert from "./uint8ArrayConvert";

describe("Uint8ArrayConvert", () => {
  describe("Uint8ArrayConvert::concat", () => {
    it("should concatenate the arrays in order", () => {
      expect.assertions(1);
      const result = Uint8ArrayConvert.concat([Uint8Array.of(1, 2), new Uint8Array(), Uint8Array.of(3)]);
      expect(result).toStrictEqual(Uint8Array.of(1, 2, 3));
    });

    it("should return an empty array when there is nothing to concatenate", () => {
      expect.assertions(1);
      expect(Uint8ArrayConvert.concat([])).toStrictEqual(new Uint8Array());
    });
  });

  describe("Uint8ArrayConvert::areEqual", () => {
    it.each([
      ["the same bytes", Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 3), true],
      ["two empty arrays", new Uint8Array(), new Uint8Array(), true],
      ["other bytes", Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 4), false],
      ["a prefix", Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2), false],
    ])("should compare %s", (_, bytesA, bytesB, expected) => {
      expect.assertions(1);
      expect(Uint8ArrayConvert.areEqual(bytesA, bytesB)).toStrictEqual(expected);
    });
  });
});
