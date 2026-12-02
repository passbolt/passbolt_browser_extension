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
 * @since         4.6.0
 *
 * On extension update available service
 */
import AuthenticationStatusService from "../authenticationStatusService";
import MfaAuthenticationRequiredError from "../../error/mfaAuthenticationRequiredError";
import WebIntegrationPagemod from "../../pagemod/webIntegrationPagemod";
import WorkerService from "../worker/workerService";
import PublicWebsiteSignInPagemod from "../../pagemod/publicWebsiteSignInPagemod";
import getActiveAccountService from "../account/getActiveAccountService";
import BuildApiClientOptionsService from "../account/buildApiClientOptionsService";
import GetOrFindActiveSessionService from "../activeSession/getOrFindActiveSessionService";

const PASSBOLT_EXTENSION_UPDATE = "passboltExtensionUpdate";

class OnExtensionUpdateAvailableService {
  /**
   * Execute the OnExtensionUpdateAvailableService process
   * @returns {Promise<void>}
   */
  static async exec() {
    if (await isUserAuthenticated()) {
      await browser.storage.session.set({ [PASSBOLT_EXTENSION_UPDATE]: true });
    } else {
      await OnExtensionUpdateAvailableService.cleanAndReload();
    }
  }

  /**
   * Clean and reload the new extension
   * @return {Promise<void>}
   */
  static async cleanAndReload() {
    await WorkerService.destroyWorkersByName([WebIntegrationPagemod.appName, PublicWebsiteSignInPagemod.appName]);
    browser.runtime.reload();
  }

  /**
   * Handles user logged out event
   * It triggers a runtime reload if an extension update was available while the user was signed in.
   */
  static async handleUserLoggedOut() {
    const shouldUpdate = await browser.storage.session.get(PASSBOLT_EXTENSION_UPDATE);
    if (shouldUpdate && shouldUpdate[PASSBOLT_EXTENSION_UPDATE]) {
      await browser.storage.session.remove(PASSBOLT_EXTENSION_UPDATE);
      await OnExtensionUpdateAvailableService.cleanAndReload();
    }
  }
}

/**
 * Check if the user is authenticated, online or offline.
 * The browser shouldn't update the current extension when the user is signed in (including when MFA is still
 * required): the update flushes the session storage, meaning the passphrase kept in memory and the offline session
 * expiry alarm would be lost.
 * @returns {Promise<boolean>}
 */
const isUserAuthenticated = async () => {
  try {
    const account = await getActiveAccountService.get();
    const apiClientOptions = BuildApiClientOptionsService.buildFromAccount(account);
    const getOrFindActiveSessionService = new GetOrFindActiveSessionService(account, apiClientOptions);
      const activeSession = await getOrFindActiveSessionService.getOrFind();
    return activeSession.isAuthenticated;
  } catch (error) {

    /*
     * Service unavailable
     */
    console.debug("The Service is unavailable to check if the user is authenticated");
    console.error(error);
    return false;
  }
};

export default OnExtensionUpdateAvailableService;
