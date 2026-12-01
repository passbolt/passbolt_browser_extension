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

import { Stylesheet } from "./stylesheet";
import themes from "passbolt-styleguide/build/css/themes/themes.json";
import { generateAccountId } from "../../../background_page/utils/accountId";

global.document = { querySelector: () => null };
window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });

describe("Stylesheet", () => {
  describe("::isValidTheme", () => {
    it("should accept every theme of the styleguide", () => {
      expect.assertions(themes.length);
      const stylesheet = new Stylesheet();
      themes.forEach((theme) => expect(stylesheet.isValidTheme(theme)).toBe(true));
    });

    it("should reject a theme unknown to the styleguide", () => {
      expect.assertions(1);
      const stylesheet = new Stylesheet();
      expect(stylesheet.isValidTheme("foo")).toBe(false);
    });
  });

  describe("::getThemeFromLocalStorage", () => {
    const domain = "https://passbolt.local";
    const userId = "f848277c-5398-58f8-a82a-72397af2d450";
    const themeStorageKey = `theme-${generateAccountId(domain, userId)}`;

    /**
     * Mock the local storage of the stylesheet.
     * @param {Stylesheet} stylesheet The stylesheet
     * @param {object} storage The local storage content
     */
    const mockLocalStorage = (storage) =>
      jest
        .spyOn(Stylesheet.prototype, "getLocalStorage")
        .mockImplementation(async (keys) =>
          Object.fromEntries(keys.filter((key) => key in storage).map((key) => [key, storage[key]])),
        );

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("should read the theme of the active account of the accounts local storage", async () => {
      expect.assertions(2);
      mockLocalStorage({
        accounts: [{ type: "AccountRecovery" }, { type: "Account", domain, user_id: userId }],
        [themeStorageKey]: { name: "midgar" },
      });
      const stylesheet = new Stylesheet();

      const theme = await stylesheet.getThemeFromLocalStorage();

      expect(theme).toEqual("midgar");
      expect(stylesheet.themeStorageKey).toEqual(themeStorageKey);
    });

    it("should fallback on the legacy config to find the account when the accounts local storage has no active account", async () => {
      expect.assertions(2);
      mockLocalStorage({
        _passbolt_data: { config: { "user.settings.trustedDomain": domain, "user.id": userId } },
        [themeStorageKey]: { name: "solarized_dark" },
      });
      const stylesheet = new Stylesheet();

      const theme = await stylesheet.getThemeFromLocalStorage();

      expect(theme).toEqual("solarized_dark");
      expect(stylesheet.themeStorageKey).toEqual(themeStorageKey);
    });

    it("should return null when no account is configured", async () => {
      expect.assertions(2);
      mockLocalStorage({});
      const stylesheet = new Stylesheet();

      const theme = await stylesheet.getThemeFromLocalStorage();

      expect(theme).toBeNull();
      expect(stylesheet.themeStorageKey).toBeNull();
    });
  });

  describe("::handleStorageChange", () => {
    it("should update the theme when the active account is written in the accounts local storage", async () => {
      expect.assertions(2);
      const stylesheet = new Stylesheet();
      stylesheet.theme = "default";
      jest.spyOn(stylesheet, "getThemeFromLocalStorage").mockResolvedValue("midgar");
      jest.spyOn(stylesheet, "updateStylesWithUserPreferences").mockImplementation(() => {});

      await stylesheet.handleStorageChange({ accounts: { newValue: [] } });

      expect(stylesheet.theme).toEqual("midgar");
      expect(stylesheet.updateStylesWithUserPreferences).toHaveBeenCalled();
    });
  });
});
