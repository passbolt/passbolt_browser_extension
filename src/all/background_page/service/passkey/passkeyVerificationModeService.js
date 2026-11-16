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
 * @since         5.18.0
 */
import PasskeyVerificationPreferenceEntity from "passbolt-styleguide/src/shared/models/entity/passkey/passkeyVerificationPreferenceEntity";
import {
  PASSKEY_PROMPT_PURPOSE_UNLOCK,
  PASSKEY_PROMPT_PURPOSE_VERIFY,
  PASSKEY_PROMPT_PURPOSE_VERIFY_ORGANISATION,
} from "passbolt-styleguide/src/shared/constants/passkey.const";
import InformMenuPagemod from "../../pagemod/informMenuPagemod";
import GetOrFindSiteSettingsService from "../siteSettings/getOrFindSiteSettingsService";
import RequestInQuickAccessService from "../ui/requestInQuickAccessService";
import GetOrFindPasskeyVerificationPreferenceService from "./getOrFindPasskeyVerificationPreferenceService";
import UpdatePasskeyVerificationPreferenceService from "./updatePasskeyVerificationPreferenceService";

/**
 * Resolves how a passkey request requiring user verification is verified, from the organisation policy and the
 * user's preference, asking the user for the preference the first time.
 */
class PasskeyVerificationModeService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.getOrFindSiteSettingsService = new GetOrFindSiteSettingsService(account, apiClientOptions);
    this.getOrFindPasskeyVerificationPreferenceService = new GetOrFindPasskeyVerificationPreferenceService(
      account,
      apiClientOptions,
    );
    this.updatePasskeyVerificationPreferenceService = new UpdatePasskeyVerificationPreferenceService(
      account,
      apiClientOptions,
    );
  }

  /**
   * Get the purpose of the passphrase prompt for a request requiring user verification. Strict verification prompts
   * every time: "verify-organisation" when the organisation policy enforces it, "verify" when the user chose it. The
   * user's non strict choice gives "unlock", a prompt only when the passphrase is not remembered.
   * @param {Worker} worker The worker of the user's choice: QuickAccess or the in-form menu.
   * @param {string} rpId The relying party id the choice screen names.
   * @returns {Promise<string>}
   * @throws {UserAbortsOperationError} If the user closes the choice screen.
   */
  async getPromptPurpose(worker, rpId) {
    const siteSettings = await this.getOrFindSiteSettingsService.getOrFind();
    if (!siteSettings?.canUsersChoosePasskeyVerification) {
      return PASSKEY_PROMPT_PURPOSE_VERIFY_ORGANISATION;
    }

    const preference =
      (await this.getOrFindPasskeyVerificationPreferenceService.getOrFind()) ??
      (await this.askPreference(worker, rpId));
    return preference.isStrict ? PASSKEY_PROMPT_PURPOSE_VERIFY : PASSKEY_PROMPT_PURPOSE_UNLOCK;
  }

  /**
   * Ask the user for their preference and save it: QuickAccess shows the choice screen itself, the in-form menu opens
   * QuickAccess for it.
   * @param {Worker} worker The worker of the user's choice.
   * @param {string} rpId The relying party id the choice screen names.
   * @returns {Promise<PasskeyVerificationPreferenceEntity>}
   * @private
   */
  async askPreference(worker, rpId) {
    const value =
      worker.name === InformMenuPagemod.appName
        ? await RequestInQuickAccessService.request("passkey-verification-preference", [
            { name: "passkeyRpId", value: rpId },
          ])
        : await worker.port.request("passbolt.passkey.request-verification-preference", { rpId });
    const preference = new PasskeyVerificationPreferenceEntity({ value });
    return this.updatePasskeyVerificationPreferenceService.update(preference);
  }
}

export default PasskeyVerificationModeService;
