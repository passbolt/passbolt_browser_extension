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
import PasskeyBridgeRateLimitContentScriptService from "./passkeyBridgeRateLimitContentScriptService";

describe("PasskeyBridgeRateLimitContentScriptService", () => {
  let service;

  /**
   * Ask the limit for the given number of requests.
   * @param {number} count The number of requests.
   * @returns {Array<boolean>} Whether each request was accepted.
   */
  const acceptRequests = (count) => Array.from({ length: count }, () => service.accept());

  beforeEach(() => {
    jest.useFakeTimers();
    service = new PasskeyBridgeRateLimitContentScriptService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("::accept", () => {
    it("should accept 5 requests within a second and refuse the next one", () => {
      expect.assertions(1);
      expect(acceptRequests(6)).toStrictEqual([true, true, true, true, true, false]);
    });

    it("should accept requests again once the oldest one is a second old", () => {
      expect.assertions(2);
      acceptRequests(5);
      jest.advanceTimersByTime(999);
      expect(service.accept()).toBe(false);
      jest.advanceTimersByTime(1);
      expect(service.accept()).toBe(true);
    });

    it("should count over a sliding second, not per calendar second", () => {
      expect.assertions(2);
      service.accept();
      jest.advanceTimersByTime(600);
      acceptRequests(4);
      jest.advanceTimersByTime(400);
      // The first request left the window, the four others are still in it.
      expect(service.accept()).toBe(true);
      expect(service.accept()).toBe(false);
    });

    it("should not count the requests it refuses", () => {
      expect.assertions(1);
      acceptRequests(5);
      jest.advanceTimersByTime(500);
      acceptRequests(10);
      jest.advanceTimersByTime(500);
      expect(service.accept()).toBe(true);
    });

    it("should accept requests again a second later when the system clock is set back", () => {
      expect.assertions(1);
      acceptRequests(5);
      jest.setSystemTime(Date.now() - 60_000);
      jest.advanceTimersByTime(1000);
      expect(service.accept()).toBe(true);
    });
  });
});
