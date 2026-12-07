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
import Base64UrlConvert from "./base64UrlConvert";

describe("Base64UrlConvert", () => {
  describe("Base64UrlConvert::toBase64Url", () => {
    it("should encode bytes with the url alphabet and without padding", () => {
      expect.assertions(3);
      expect(Base64UrlConvert.toBase64Url(new Uint8Array([0xfb, 0xff, 0xbf]))).toStrictEqual("-_-_");
      expect(Base64UrlConvert.toBase64Url(new Uint8Array([1, 2, 3, 4]))).toStrictEqual("AQIDBA");
      expect(Base64UrlConvert.toBase64Url(new Uint8Array())).toStrictEqual("");
    });
  });

  describe("Base64UrlConvert::fromBase64Url", () => {
    it("should decode base64url without padding", () => {
      expect.assertions(3);
      expect(Base64UrlConvert.fromBase64Url("-_-_")).toStrictEqual(new Uint8Array([0xfb, 0xff, 0xbf]));
      expect(Base64UrlConvert.fromBase64Url("AQIDBA")).toStrictEqual(new Uint8Array([1, 2, 3, 4]));
      expect(Base64UrlConvert.fromBase64Url("")).toStrictEqual(new Uint8Array());
    });

    it.each([
      ["padding", "AQIDBA=="],
      ["the standard alphabet", "+/+/"],
      ["whitespace", "AQID BA"],
      ["a length that cannot encode whole bytes", "AQIDB"],
      ["a value that is not a string", 42],
    ])("should refuse %s", (_, value) => {
      expect.assertions(1);
      expect(() => Base64UrlConvert.fromBase64Url(value)).toThrow(TypeError);
    });
  });
});
