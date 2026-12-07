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
 * @since         3.4.0
 */

import ResourceInProgressCacheService from "../../service/cache/resourceInProgressCache.service";
import { QuickAccessService } from "../../service/ui/quickAccess.service";
import ExternalResourceEntity from "../../model/entity/resource/external/externalResourceEntity";
import PasswordDraftsService from "../../service/passwordDraft/passwordDraftsService";
import PassphraseStorageService from "../../service/session_storage/passphraseStorageService";

/**
 * Controller related to the in-form call-to-action
 */
class WebIntegrationController {
  /**
   * WebIntegrationController constructor
   * @param {Worker} worker
   * @param {AccountEntity} account the user account
   */
  constructor(worker, account) {
    this.worker = worker;
    this.passwordDraftsService = new PasswordDraftsService(account);
  }

  /**
   * Request the initial configuration of the in-form menu
   */
  async autosave(resourceToSave) {
    const queryParameters = [{ name: "feature", value: "autosave-credentials" }];
    // Request username and password
    const url = new URL(resourceToSave.url);
    const resourceDto = {
      name: resourceToSave.name,
      uris: [`${url.protocol}//${url.host}${url.pathname}`],
      username: resourceToSave.username,
      secret_clear: resourceToSave.password,
    };
    const resource = new ExternalResourceEntity(resourceDto);
    await ResourceInProgressCacheService.set(resource);

    const passwordDraftId = await this.completePasswordDraft(resourceToSave);
    if (passwordDraftId) {
      // The save window removes this draft once the password is saved or dismissed.
      queryParameters.push({ name: "passwordDraftId", value: passwordDraftId });
    }
    QuickAccessService.open(queryParameters);
  }

  /**
   * Complete the password draft of the submitted page with the submitted credentials.
   * The draft is signed only if the passphrase is remembered: the user is never prompted here.
   * A failure does not prevent the autosave.
   * @param {{username: string, password: string, url: string}} credentials The submitted credentials.
   * @returns {Promise<string|null>} The identifier of the completed draft, null if none.
   * @private
   */
  async completePasswordDraft(credentials) {
    try {
      const passphrase = await PassphraseStorageService.get();
      return await this.passwordDraftsService.updateWithSubmittedCredentials(credentials, passphrase);
    } catch (error) {
      console.error(error);
      return null;
    }
  }
}

export default WebIntegrationController;
