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
import PasskeyRequestSerializer, { MAX_REQUEST_DEPTH } from "./passkeyRequestSerializer";
import {
  hookCreateRequestWithBytes,
  hookGetRequestWithPrfByCredential,
  nestedObject,
  requestsLongerInJsonThanTheirValues,
  tableOfSharedRows,
} from "./passkeyRequestSerializer.test.data";
import {
  PASSKEY_MAX_REQUEST_SIZE as MAX_REQUEST_SIZE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
} from "../../../../common/passkey/passkeyBridgeProtocol";

describe("PasskeyRequestSerializer", () => {
  describe("PasskeyRequestSerializer::copy", () => {
    it("should copy the request into JSON-safe data, with its bytes in base64url", () => {
      expect.assertions(2);
      const copy = PasskeyRequestSerializer.copy(hookCreateRequestWithBytes());
      expect(copy).toStrictEqual({
        type: PASSKEY_REQUEST_TYPE,
        version: PASSKEY_PROTOCOL_VERSION,
        requestType: "create",
        publicKey: {
          challenge: { $bytes: "AQIDBA" },
          rp: { id: "localhost", name: "Localhost" },
          user: { id: { $bytes: "-vv8" }, name: "ada", displayName: "Ada" },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          excludeCredentials: [{ type: "public-key", id: { $bytes: "_v0" } }],
          timeout: 60000,
          extensions: { credProps: true },
        },
      });
      expect(JSON.parse(JSON.stringify(copy))).toStrictEqual(copy);
    });

    it("should copy PRF inputs per credential within the depth limit", () => {
      expect.assertions(1);
      const copy = PasskeyRequestSerializer.copy(hookGetRequestWithPrfByCredential());
      expect(copy.publicKey.extensions.prf.evalByCredential).toStrictEqual({
        AQID: { first: { $bytes: "BQ" }, second: { $bytes: "Bg" } },
      });
    });

    it("should not be affected by changes made to the request after the copy", () => {
      expect.assertions(3);
      const request = hookCreateRequestWithBytes();
      const copy = PasskeyRequestSerializer.copy(request);
      request.requestType = "get";
      request.publicKey.rp.id = "bank.example";
      new Uint8Array(request.publicKey.challenge)[0] = 9;
      expect(copy.requestType).toBe("create");
      expect(copy.publicKey.rp.id).toBe("localhost");
      expect(copy.publicKey.challenge).toStrictEqual({ $bytes: "AQIDBA" });
    });

    it("should only copy own enumerable string keys", () => {
      expect.assertions(1);
      const request = Object.create(null);
      request.kept = "yes";
      request[Symbol("hidden")] = "no";
      Object.defineProperty(request, "notEnumerable", { value: "no", enumerable: false });
      expect(PasskeyRequestSerializer.copy(request)).toStrictEqual({ kept: "yes" });
    });

    it("should accept a request nested as deep as the limit", () => {
      expect.assertions(1);
      expect(() => PasskeyRequestSerializer.copy(nestedObject(MAX_REQUEST_DEPTH))).not.toThrow();
    });

    it("should refuse a request nested deeper than the limit", () => {
      expect.assertions(1);
      expect(() => PasskeyRequestSerializer.copy(nestedObject(MAX_REQUEST_DEPTH + 1))).toThrow(RangeError);
    });

    it("should refuse a request with more bytes than the limit, counted as their base64url length", () => {
      expect.assertions(2);
      // The JSON form {"challenge":{"$bytes":"<base64url>"}} adds 27 characters around the bytes.
      const bytesWithinTheLimit = Math.floor(((MAX_REQUEST_SIZE - 27) * 3) / 4);
      expect(() => PasskeyRequestSerializer.copy({ challenge: new Uint8Array(bytesWithinTheLimit) })).not.toThrow();
      expect(() => PasskeyRequestSerializer.copy({ challenge: new Uint8Array((MAX_REQUEST_SIZE * 3) / 4) })).toThrow(
        RangeError,
      );
    });

    it("should refuse a request with more characters than the limit, counting all of its strings", () => {
      expect.assertions(1);
      const halfOfTheLimit = "a".repeat(MAX_REQUEST_SIZE / 2);
      expect(() => PasskeyRequestSerializer.copy({ name: halfOfTheLimit, displayName: halfOfTheLimit })).toThrow(
        RangeError,
      );
    });

    it("should refuse a request with more values than the limit", () => {
      expect.assertions(1);
      expect(() => PasskeyRequestSerializer.copy({ publicKey: { values: new Array(200000).fill(0) } })).toThrow(
        RangeError,
      );
    });

    it("should refuse a request that copies to more values than the limit through shared references", () => {
      expect.assertions(1);
      expect(() => PasskeyRequestSerializer.copy({ publicKey: { table: tableOfSharedRows(1000, 1000) } })).toThrow(
        RangeError,
      );
    });

    it.each(requestsLongerInJsonThanTheirValues())(
      "should refuse a request whose JSON form is longer than the limit: %s",
      (_, request) => {
        expect.assertions(1);
        expect(() => PasskeyRequestSerializer.copy(request)).toThrow(RangeError);
      },
    );

    it("should refuse a request with a __proto__ key", () => {
      expect.assertions(1);
      const request = JSON.parse('{"publicKey":{"__proto__":{"rpId":"bank.example"}}}');
      expect(() => PasskeyRequestSerializer.copy(request)).toThrow(TypeError);
    });

    it.each([
      ["a function", () => {}],
      ["a symbol", Symbol("symbol")],
      ["a bigint", BigInt(1)],
      ["NaN", NaN],
      ["Infinity", Infinity],
      ["a class instance", new (class Challenge {})()],
      ["a date", new Date()],
      ["a map", new Map()],
      ["undefined in an array", [undefined]],
      ["an object that pretends to be bytes", { $bytes: "AQIDBA" }],
    ])("should refuse a request that contains %s", (_, value) => {
      expect.assertions(1);
      expect(() => PasskeyRequestSerializer.copy({ publicKey: { value } })).toThrow(TypeError);
    });
  });
});
