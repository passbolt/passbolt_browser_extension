/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) Passbolt SARL (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         2.12.0
 */

import { generateAccountId } from "../../../background_page/utils/accountId";

(function () {
  /**
   * The local storage keys, keep them in sync with ThemeLocalStorage and the legacy storage (sdk/storage.js).
   */
  const THEME_LOCAL_STORAGE_KEY = "theme";
  const LEGACY_LOCAL_STORAGE_KEY = "_passbolt_data";

  class Stylesheet {
    constructor() {
      this.bindCallbacks();
      this.init();
    }

    /**
     * Bind callbacks
     */
    bindCallbacks() {
      this.handleStorageChange = this.handleStorageChange.bind(this);
      this.setThemeFromOsPreference = this.setThemeFromOsPreference.bind(this);
    }

    /**
     * Initialise to get the theme from local storage or OS preference
     */
    async init() {
      const theme = await this.getThemeFromLocalStorage();
      if (theme) {
        this.theme = theme;
      } else {
        this.mediaQueryPreferColor = window.matchMedia("(prefers-color-scheme: dark)");
        this.setThemeFromOsPreference(this.mediaQueryPreferColor);
        this.mediaQueryPreferColor.addEventListener("change", this.setThemeFromOsPreference);
      }
      this.updateStylesWithUserPreferences();
      chrome.storage.onChanged.addListener(this.handleStorageChange);
    }

    /**
     * Update link reference with the theme
     */
    updateStylesWithUserPreferences() {
      const cssInfoTag = document.querySelector("#stylesheet-manager");
      if (!cssInfoTag) {
        return;
      }

      const cssFile = cssInfoTag.dataset.file;

      this.getLinkTag().setAttribute("href", `/webAccessibleResources/css/themes/${this.theme}/${cssFile}`);
    }

    /**
     * Get link tag
     * @returns {Element}
     */
    getLinkTag() {
      let link = document.querySelector("#stylesheet");
      if (link) {
        return link;
      }

      link = document.createElement("link");
      link.setAttribute("id", "stylesheet");
      link.setAttribute("media", "all");
      link.setAttribute("rel", "stylesheet");

      document.querySelector("head").appendChild(link);

      return link;
    }

    /**
     * Handle storage change to update the theme
     * @param changes The change from the local storage
     */
    async handleStorageChange(changes) {
      const isThemeChange =
        changes[LEGACY_LOCAL_STORAGE_KEY] || (this.themeStorageKey && changes[this.themeStorageKey]);
      if (!isThemeChange) {
        return;
      }
      const theme = await this.getThemeFromLocalStorage();
      if (theme && this.theme !== theme) {
        this.theme = theme;
        this.updateStylesWithUserPreferences();
        this.mediaQueryPreferColor?.removeEventListener("change", this.setThemeFromOsPreference);
      }
    }

    /**
     * Get the local storage
     * @param {Array<string>} keys The keys to get
     * @returns {Promise<object>}
     */
    async getLocalStorage(keys) {
      return new Promise((resolve) => {
        chrome.storage.local.get(keys, (result) => resolve(result));
      });
    }

    /**
     * Get the theme from the local storage, or fallback on the legacy config theme.
     * @returns {Promise<string|null>} null if no valid theme is defined
     */
    async getThemeFromLocalStorage() {
      const { [LEGACY_LOCAL_STORAGE_KEY]: legacyData } = await this.getLocalStorage([LEGACY_LOCAL_STORAGE_KEY]);
      const config = legacyData?.config;
      const accountId = this.getActiveAccountId(config);
      this.themeStorageKey = accountId ? `${THEME_LOCAL_STORAGE_KEY}-${accountId}` : null;

      if (this.themeStorageKey) {
        const themeStorageData = await this.getLocalStorage([this.themeStorageKey]);
        const theme = themeStorageData[this.themeStorageKey]?.name;
        if (this.isValidTheme(theme)) {
          return theme;
        }
      }

      // TODO: Should be removed with the legacy storage, the theme is only written in the theme local storage now.
      const legacyTheme = config?.["user.settings.theme"];
      return this.isValidTheme(legacyTheme) ? legacyTheme : null;
    }

    /**
     * Get the active account id from the legacy config.
     * Keep it in sync with GetActiveAccountService, it cannot be imported here as it would bundle openpgp.
     * @param {object} [config] The legacy config
     * @returns {string|null} null if no account is configured
     */
    getActiveAccountId(config) {
      /*
       * TODO: Should follow the GetActiveAccountService migration of the account to the accounts local storage:
       * - When the account is migrated: read the domain and user_id of the "Account" type entry of the "accounts" local
       *   storage first, fallback on this legacy config, and watch "accounts" in handleStorageChange.
       * - When the legacy storage is removed: read the account only from "accounts", remove the legacy config reads
       *   (account and theme fallback), and stop watching LEGACY_LOCAL_STORAGE_KEY in handleStorageChange.
       */
      const domain = config?.["user.settings.trustedDomain"];
      const userId = config?.["user.id"];
      return domain && userId ? generateAccountId(domain, userId) : null;
    }

    /**
     * Set theme according to the OS preference
     * @param mediaQueryPreferColor
     */
    setThemeFromOsPreference(mediaQueryPreferColor) {
      this.theme = mediaQueryPreferColor.matches ? "midgar" : "default";
      this.updateStylesWithUserPreferences();
    }

    /**
     * Is valid theme
     * @param theme
     * @returns {boolean}
     */
    isValidTheme(theme) {
      const whitelist = ["default", "midgar", "solarized_light", "solarized_dark", "sakura", "layette"];
      return whitelist.includes(theme);
    }
  }

  new Stylesheet();
})();
