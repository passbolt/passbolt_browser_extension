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
import { RESOURCE_TYPE_V5_PASSKEY_SLUG } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeSchemasDefinition";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import hasUrlSameOrigin from "../../utils/url/hasSameOriginUrl";
import GetOrFindActiveSessionService from "../activeSession/getOrFindActiveSessionService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import GetOrFindSiteSettingsService from "../siteSettings/getOrFindSiteSettingsService";
import WebauthnClientService from "./webauthnClientService";

/**
 * Decides whether passbolt may serve a passkey request, for every way a request reaches passbolt. Anything it refuses
 * steps aside to the browser, which applies its own checks and errors or serves the request with another authenticator.
 */
class PreparePasskeyRequestService {
  /**
   * @constructor
   * @param {AccountEntity} account The user account.
   * @param {ApiClientOptions} apiClientOptions The api client options.
   */
  constructor(account, apiClientOptions) {
    this.account = account;
    this.getOrFindActiveSessionService = new GetOrFindActiveSessionService(account, apiClientOptions);
    this.getOrFindResourceTypesService = new GetOrFindResourceTypesService(account, apiClientOptions);
    this.getOrFindSiteSettingsService = new GetOrFindSiteSettingsService(account, apiClientOptions);
  }

  /**
   * Check that passbolt may serve the request, and prepare it. The checks that need no network come first.
   * @param {string} origin The origin of the calling document, verified from the port sender.
   * @param {PasskeyBridgeRequestEntity} request The request of the page.
   * @returns {Promise<{options: PasskeyCredentialCreationOptionsEntity|PasskeyCredentialRequestOptionsEntity, rpId: string, clientDataJson: Uint8Array, origin: string}>}
   * @throws {PasskeyStepAsideError} If passbolt may not serve the request.
   * @throws {EntityValidationError} If the options of the page are not valid.
   */
  async prepare(origin, request) {
    // Passbolt never answers on its own instance, which uses WebAuthn for its own sign-in.
    if (hasUrlSameOrigin(origin, this.account.domain)) {
      throw new PasskeyStepAsideError("The request comes from the passbolt instance.");
    }
    const isCreate = request.requestType === "create";
    const options = isCreate
      ? new PasskeyCredentialCreationOptionsEntity(request.publicKey)
      : new PasskeyCredentialRequestOptionsEntity(request.publicKey);
    const { rpId, clientDataJson } = isCreate
      ? WebauthnClientService.prepareCreate(origin, options)
      : WebauthnClientService.prepareGet(origin, options, request.mediation);
    // A subdomain page may claim the instance host, whose passkeys the API accepts for passbolt sign-in.
    if (rpId === new URL(this.account.domain).hostname) {
      throw new PasskeyStepAsideError("The relying party is the passbolt instance.");
    }
    await this.assertSignedIn();
    await this.assertPasskeyResourceTypesEnabled();
    await this.assertInterceptionEnabled();
    await this.assertPasskeyTypeEnabled();
    return { options, rpId, clientDataJson, origin };
  }

  /**
   * Assert the user is signed in online, multi-factor authentication included: saving a passkey needs the server.
   * @returns {Promise<void>}
   * @throws {PasskeyStepAsideError} If the user is not signed in, or signed in offline.
   * @private
   */
  async assertSignedIn() {
    const activeSession = await this.getOrFindActiveSessionService.getOrFind();
    if (!activeSession.isAuthenticated || activeSession.isMfaRequired || activeSession.isSessionOffline) {
      throw new PasskeyStepAsideError("The user is not signed in online.");
    }
  }

  /**
   * Assert the organization has the passkey resource types feature enabled.
   * @returns {Promise<void>}
   * @throws {PasskeyStepAsideError} If the feature is disabled, or the site settings are unavailable.
   * @private
   */
  async assertPasskeyResourceTypesEnabled() {
    const siteSettings = await this.getOrFindSiteSettingsService.getOrFind();
    if (!siteSettings?.canIUse("passkeyResourceTypes")) {
      throw new PasskeyStepAsideError("The passkey resource types are disabled.");
    }
  }

  /**
   * Assert the organization lets passbolt intercept the passkey requests of web pages. The background decides every
   * request: a tab opened before the passkey scripts were unregistered keeps them and still relays.
   * @returns {Promise<void>}
   * @throws {PasskeyStepAsideError} If the interception is disabled, or the site settings are unavailable.
   * @private
   */
  async assertInterceptionEnabled() {
    const siteSettings = await this.getOrFindSiteSettingsService.getOrFind();
    if (!siteSettings?.isPasskeyInterceptionEnabled) {
      throw new PasskeyStepAsideError("The passkey interception is disabled.");
    }
  }

  /**
   * Assert the organization allows passkey resources.
   * @returns {Promise<void>}
   * @throws {PasskeyStepAsideError} If the passkey resource type is disabled or unknown.
   * @private
   */
  async assertPasskeyTypeEnabled() {
    const resourceTypes = await this.getOrFindResourceTypesService.getOrFindAll();
    if (!resourceTypes?.hasOneWithSlug(RESOURCE_TYPE_V5_PASSKEY_SLUG)) {
      throw new PasskeyStepAsideError("The passkey resource type is not enabled.");
    }
  }
}

export default PreparePasskeyRequestService;
