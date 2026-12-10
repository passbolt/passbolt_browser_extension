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
 * @since         6.0.0
 */
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import AbstractLocalStorage from "./abstractLocalStorage";

export const SITE_SETTINGS = "site-settings";

/**
 * Per-account local storage for site settings, backed by `browser.storage.local`
 * under the key `site-settings-{accountId}`, with an in-memory runtime cache.
 */
class SiteSettingsLocalStorage extends AbstractLocalStorage {
  /**
   * Get the key property
   * @return {string}
   */
  get key() {
    return SITE_SETTINGS;
  }

  /**
   * Get the entity class
   * @return {LocaleEntity}
   */
  get entityClass() {
    return SiteSettingsEntity;
  }
}

export default SiteSettingsLocalStorage;
