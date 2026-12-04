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
import PendingPasskeyRequestsRuntimeCache from "./pendingPasskeyRequestsRuntimeCache";

describe("PendingPasskeyRequestsRuntimeCache", () => {
  const entry = { bridgePort: {}, pendingRequest: { requestType: "get" }, settle: jest.fn(), isHeld: true };

  beforeEach(() => {
    PendingPasskeyRequestsRuntimeCache.flushAll();
  });

  it("should give the entry set for a request, and every entry with its request id", () => {
    expect.assertions(2);
    PendingPasskeyRequestsRuntimeCache.set("request-id", entry);
    expect(PendingPasskeyRequestsRuntimeCache.get("request-id")).toBe(entry);
    expect(PendingPasskeyRequestsRuntimeCache.entries()).toStrictEqual([["request-id", entry]]);
  });

  it("should drop the entry of a request", () => {
    expect.assertions(2);
    PendingPasskeyRequestsRuntimeCache.set("request-id", entry);
    PendingPasskeyRequestsRuntimeCache.delete("request-id");
    expect(PendingPasskeyRequestsRuntimeCache.get("request-id")).toBeUndefined();
    expect(PendingPasskeyRequestsRuntimeCache.entries()).toStrictEqual([]);
  });

  it("should drop every entry", () => {
    expect.assertions(1);
    PendingPasskeyRequestsRuntimeCache.set("request-id", entry);
    PendingPasskeyRequestsRuntimeCache.set("other-request-id", entry);
    PendingPasskeyRequestsRuntimeCache.flushAll();
    expect(PendingPasskeyRequestsRuntimeCache.entries()).toStrictEqual([]);
  });
});
