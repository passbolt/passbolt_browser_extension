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
import RpIdUtils from "./rpIdUtils";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";

describe("RpIdUtils", () => {
  describe("::determine", () => {
    it.each([
      ["the host when the page gives no relying party id", "https://www.example.com", undefined, "www.example.com"],
      ["the relying party id equal to the host", "https://www.example.com", "www.example.com", "www.example.com"],
      ["a registrable domain suffix of the host", "https://login.www.example.co.uk", "example.co.uk", "example.co.uk"],
      ["a host under a private public suffix", "https://foo.github.io", "foo.github.io", "foo.github.io"],
      ["localhost", "http://localhost:3000", undefined, "localhost"],
      ["a host with an underscore in a sub domain", "https://my_app.example.com", undefined, "my_app.example.com"],
      [
        "a suffix of a host whose own label cannot be stored",
        "https://-login.example.com",
        "example.com",
        "example.com",
      ],
    ])("should accept %s", (_, origin, requestedRpId, expectedRpId) => {
      expect.assertions(1);
      expect(RpIdUtils.determine(origin, requestedRpId)).toStrictEqual(expectedRpId);
    });

    it.each([
      ["an IPv4 host", "https://127.0.0.1", undefined],
      ["an IPv6 host", "https://[::1]", undefined],
      ["a public suffix", "https://www.example.co.uk", "co.uk"],
      ["a private public suffix", "https://foo.github.io", "github.io"],
      ["an id inside the public suffix of the host", "https://example.compute.amazonaws.com", "compute.amazonaws.com"],
      [
        "an id inside a private public suffix of the host",
        "https://bucket.s3.dualstack.us-east-1.amazonaws.com",
        "dualstack.us-east-1.amazonaws.com",
      ],
      ["another domain", "https://www.example.com", "example.org"],
      ["a suffix that is not a whole label", "https://www.example.com", "ample.com"],
      ["a sub domain of the host", "https://example.com", "www.example.com"],
      ["an id in upper case", "https://www.example.com", "Example.com"],
      ["an id with a trailing dot", "https://www.example.com", "example.com."],
      ["an empty id", "https://www.example.com", ""],
      ["a host with a trailing dot", "https://www.example.com.", undefined],
      ["a public suffix on a host with a trailing dot", "https://evil.com.", "com."],
      ["an empty id on a host with a trailing dot", "https://evil.com.", ""],
      [
        "an id above a wildcard public suffix, from a host with a label edged with a hyphen",
        "https://a-.evil.foo.kawasaki.jp",
        "kawasaki.jp",
      ],
      ["a host with a label starting with a hyphen", "https://-login.example.com", undefined],
      ["a host with a label longer than 63 characters", `https://${"a".repeat(64)}.example.com`, undefined],
    ])("should step aside from %s", (_, origin, requestedRpId) => {
      expect.assertions(1);
      expect(() => RpIdUtils.determine(origin, requestedRpId)).toThrow(PasskeyStepAsideError);
    });
  });
});
