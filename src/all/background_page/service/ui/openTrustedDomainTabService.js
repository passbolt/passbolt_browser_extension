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
 * @since         5.10.0
 */

import BrowserTabService from "./browserTab.service";

export default class OpenTrustedDomainTabService {
  /**
   * Constructor
   * @param {AccountEntity} account The account
   */
  constructor(account) {
    this.account = account;
  }
  /**
   * Opens the trusted domain in a new tab
   * @returns {Promise<void>}
   */
  async openTab() {
    const domain = this.account.domain;

    await BrowserTabService.openTab(domain);
  }
}
