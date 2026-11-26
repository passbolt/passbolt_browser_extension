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

import AbstractLocalStorage from "./abstractLocalStorage";
import LocaleEntity from "../../model/entity/locale/localeEntity";

export const LOCALE = "locale";

class LocaleLocalStorage extends AbstractLocalStorage {
  /**
   * Get the key property
   * @return {string}
   */
  get key() {
    return LOCALE;
  }

  /**
   * Get the entity class
   * @return {LocaleEntity}
   */
  get entityClass() {
    return LocaleEntity;
  }
}

export default LocaleLocalStorage;
