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
import CanonicalJsonUtils from "./canonicalJson";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";

describe("CanonicalJsonUtils", () => {
  describe("::stringify", () => {
    /**
     * Return the keys of all the objects of a value, depth first, in their order.
     * @param {*} value The value
     * @returns {Array<Array<string>>}
     */
    const collectObjectKeys = (value) => {
      if (Array.isArray(value)) {
        return value.flatMap(collectObjectKeys);
      }
      if (value !== null && typeof value === "object") {
        return [Object.keys(value), ...Object.values(value).flatMap(collectObjectKeys)];
      }
      return [];
    };

    it("returns the dto as a JSON text with the keys of every object sorted, nested objects and arrays included.", () => {
      expect.assertions(2);
      const dto = { ...defaultAccountDto(), list: [{ b: 1, a: 2 }] };
      const parsed = JSON.parse(CanonicalJsonUtils.stringify(dto));
      expect(parsed).toStrictEqual(dto);
      const objectsKeys = collectObjectKeys(parsed);
      expect(objectsKeys).toStrictEqual(objectsKeys.map((keys) => [...keys].sort()));
    });

    it("returns the same text whatever the order of the dto properties.", () => {
      expect.assertions(1);
      const dto = defaultAccountDto();
      const reorderedDto = Object.fromEntries(Object.entries(dto).reverse());
      reorderedDto.security_token = Object.fromEntries(Object.entries(dto.security_token).reverse());
      expect(CanonicalJsonUtils.stringify(reorderedDto)).toStrictEqual(CanonicalJsonUtils.stringify(dto));
    });

    it("keeps an own __proto__ key, so it is part of the text.", () => {
      expect.assertions(2);
      const dto = JSON.parse('{"a":1,"__proto__":{"x":2}}');
      expect(CanonicalJsonUtils.stringify(dto)).toStrictEqual('{"__proto__":{"x":2},"a":1}');
      expect(CanonicalJsonUtils.stringify(dto)).not.toStrictEqual(CanonicalJsonUtils.stringify({ a: 1 }));
    });

    it("keeps the order of the arrays.", () => {
      expect.assertions(1);
      const dto = { array: ["c", "a", "b"] };
      expect(JSON.parse(CanonicalJsonUtils.stringify(dto)).array).toStrictEqual(["c", "a", "b"]);
    });

    it.each([
      ["a string", "passbolt", '"passbolt"'],
      ["a number", 42, "42"],
      ["a boolean", true, "true"],
      ["null", null, "null"],
    ])("serializes %s as JSON.stringify does.", (_, value, expected) => {
      expect.assertions(1);
      expect(CanonicalJsonUtils.stringify(value)).toStrictEqual(expected);
    });

    it("does not alter the given dto.", () => {
      expect.assertions(1);
      const dto = { b: { d: 1, c: 2 }, a: 1 };
      CanonicalJsonUtils.stringify(dto);
      expect(JSON.stringify(dto)).toStrictEqual('{"b":{"d":1,"c":2},"a":1}');
    });
  });
});
