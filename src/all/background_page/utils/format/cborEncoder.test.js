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
import CborEncoder from "./cborEncoder";
import Uint8ArrayConvert from "./uint8ArrayConvert";

describe("CborEncoder", () => {
  describe("CborEncoder::encode", () => {
    // Examples of RFC 8949 appendix A.
    it.each([
      [0, "00"],
      [23, "17"],
      [24, "1818"],
      [100, "1864"],
      [1000, "1903E8"],
      [1000000, "1A000F4240"],
      [4294967295, "1AFFFFFFFF"],
      [-1, "20"],
      [-10, "29"],
      [-100, "3863"],
      [-1000, "3903E7"],
      ["", "60"],
      ["a", "6161"],
      ["IETF", "6449455446"],
      ["ü", "62C3BC"],
      [new Uint8Array(), "40"],
      [Uint8Array.of(1, 2, 3, 4), "4401020304"],
      [new Map(), "A0"],
      [
        new Map([
          [1, 2],
          [3, 4],
        ]),
        "A201020304",
      ],
    ])("should encode %p as %s", (value, expectedHex) => {
      expect.assertions(1);
      expect(Uint8ArrayConvert.toHex(CborEncoder.encode(value))).toStrictEqual(expectedHex);
    });

    it("should encode the length of a byte string in the shortest head", () => {
      expect.assertions(2);
      expect(Uint8ArrayConvert.toHex(CborEncoder.encode(new Uint8Array(32)).subarray(0, 2))).toStrictEqual("5820");
      expect(Uint8ArrayConvert.toHex(CborEncoder.encode(new Uint8Array(300)).subarray(0, 3))).toStrictEqual("59012C");
    });

    it("should sort the map keys by major type, then length, then bytes", () => {
      expect.assertions(1);
      const map = new Map([
        ["a", 0],
        [-3, 0],
        [24, 0],
        [-1, 0],
        [3, 0],
        [1, 0],
      ]);
      // 01, 03, 1818, 20, 22, 6161
      expect(Uint8ArrayConvert.toHex(CborEncoder.encode(map))).toStrictEqual("A60100030018180020002200616100");
    });

    it("should encode nested maps", () => {
      expect.assertions(1);
      const map = new Map([["attStmt", new Map()]]);
      expect(Uint8ArrayConvert.toHex(CborEncoder.encode(map))).toStrictEqual("A16761747453746D74A0");
    });

    it.each([
      ["a boolean", true],
      ["null", null],
      ["a decimal number", 1.5],
      ["an array", [1]],
      ["a plain object", { a: 1 }],
      ["a map holding an unsupported value", new Map([[1, false]])],
    ])("should refuse %s", (_, value) => {
      expect.assertions(1);
      expect(() => CborEncoder.encode(value)).toThrow(TypeError);
    });

    it("should refuse an integer that does not fit in 32 bits", () => {
      expect.assertions(1);
      expect(() => CborEncoder.encode(4294967296)).toThrow(RangeError);
    });
  });
});
