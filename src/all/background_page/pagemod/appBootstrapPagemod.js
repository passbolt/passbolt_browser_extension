/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) 2023 Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) 2023 Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         4.0.0
 */
import Pagemod from "./pagemod";
import ParseAppUrlService from "../service/app/parseAppUrlService";
import { PortEvents } from "../event/portEvents";
import { AppBootstrapEvents } from "../event/appBootstrapEvents";
import GetActiveAccountService from "../service/account/getActiveAccountService";
import BuildApiClientOptionsService from "../service/account/buildApiClientOptionsService";
import FindAndUpdateActiveSessionSessionStorageService from "../service/activeSession/findAndUpdateActiveSessionSessionStorageService";
import { UserSettingsLegacyEvents } from "../event/userSettingsLegacyEvent";

class AppBootstrap extends Pagemod {
  /**
   * @inheritDoc
   * @returns {string}
   */
  get appName() {
    return "AppBootstrap";
  }

  /**
   * @inheritDoc
   */
  get contentStyleFiles() {
    return ["webAccessibleResources/css/themes/default/ext_external.min.css"];
  }

  /**
   * @inheritDoc
   */
  get contentScriptFiles() {
    return ["contentScripts/js/dist/vendors.js", "contentScripts/js/dist/app.js"];
  }

  /**
   * @inheritDoc
   */
  get events() {
    return [PortEvents, AppBootstrapEvents, UserSettingsLegacyEvents];
  }

  /**
   * @inheritDoc
   */
  get mustReloadOnExtensionUpdate() {
    return true;
  }

  /**
   * @inheritDoc
   */
  async canBeAttachedTo(frameDetails) {
    return (
      this.assertTopFrameAttachConstraint(frameDetails) &&
      (await this.assertUrlAttachConstraint(frameDetails)) &&
      (await this.assertUserAuthenticated())
    );
  }

  /**
   * Assert that the attached frame is a top frame.
   * @param {Object} frameDetails
   * @returns {boolean}
   */
  assertTopFrameAttachConstraint(frameDetails) {
    return frameDetails.frameId === Pagemod.TOP_FRAME_ID;
  }

  /**
   * Assert that the attached frame is a top frame.
   * @param {Object} frameDetails
   * @returns {Promise<boolean>}
   */
  async assertUrlAttachConstraint(frameDetails) {
    try {
      const account = await GetActiveAccountService.get();
      return ParseAppUrlService.test(account, frameDetails.url);
    } catch (error) {
      console.log(error);
      return false;
    }
  }

  /**
   * Is the constraint validated
   * @returns {Promise<boolean>}
   */
  async assertUserAuthenticated() {
    const account = await GetActiveAccountService.get();
    const apiClientOptions = BuildApiClientOptionsService.buildFromAccount(account);
    const findAndUpdateActiveSessionSessionStorageService = new FindAndUpdateActiveSessionSessionStorageService(
      account,
      apiClientOptions,
    );
    const activeSessionEntity =
      await findAndUpdateActiveSessionSessionStorageService.findAndUpdateAuthenticationStatus();
    return activeSessionEntity.isSessionOnline && activeSessionEntity.isAuthenticated;
  }
}

export default new AppBootstrap();
