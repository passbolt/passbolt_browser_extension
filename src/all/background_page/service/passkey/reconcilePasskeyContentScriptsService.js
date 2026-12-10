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
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { RESOURCE_TYPE_V5_PASSKEY_SLUG } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeSchemasDefinition";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import ResourceTypeLocalStorage from "../local_storage/resourceTypeLocalStorage";
import SiteSettingsLocalStorage from "../local_storage/siteSettingsLocalStorage";

const PASSKEY_CONTENT_SCRIPT_REGISTRATION_LOCK = "PASSKEY_CONTENT_SCRIPT_REGISTRATION_LOCK";

/** The pages that may ask for a passkey: secure contexts, the local hosts included. */
const PASSKEY_CONTENT_SCRIPT_MATCHES = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"];

/** The passkey bridge (ISOLATED world) and the passkey hook (page MAIN world), in the top frame at document_start. */
const PASSKEY_CONTENT_SCRIPTS = [
  { id: "passkey-bridge", js: ["contentScripts/js/dist/passkey-bridge/passkey-bridge.js"], world: "ISOLATED" },
  {
    id: "passkey-page-patch",
    js: ["contentScripts/js/dist/passkey-page-patch/passkey-page-patch.js"],
    world: "MAIN",
  },
];

/**
 * Registers the passkey bridge and hook as content scripts while the organisation lets passbolt serve passkeys, so
 * pages get nothing otherwise. Only top documents get them, and none on the passbolt instance's host. The registration
 * persists across browser restarts, an extension update removes it.
 */
class ReconcilePasskeyContentScriptsService {
  /**
   * Register or unregister the passkey scripts after the conditions in the account storages: the organisation switch
   * for the interception and the passkey resource type. An empty storage (signed out, not fetched yet) leaves the
   * registration as it is. Never throws, so the caller's flow continues.
   * @param {AccountEntity} account The user account.
   * @returns {Promise<void>}
   */
  static async reconcile(account) {
    try {
      await navigator.locks.request(PASSKEY_CONTENT_SCRIPT_REGISTRATION_LOCK, () =>
        ReconcilePasskeyContentScriptsService.apply(account),
      );
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Bring the registration in line with the conditions.
   * @param {AccountEntity} account The user account.
   * @returns {Promise<void>}
   * @private
   */
  static async apply(account) {
    const isAllowed = await ReconcilePasskeyContentScriptsService.isAllowed(account);
    if (isAllowed === null) {
      return;
    }
    const instanceHostPattern = ReconcilePasskeyContentScriptsService.getInstanceHostPattern(account);
    const ids = PASSKEY_CONTENT_SCRIPTS.map((script) => script.id);
    const registeredScripts = await browser.scripting.getRegisteredContentScripts({ ids });
    const registeredIds = registeredScripts.map((script) => script.id);
    // The account may have changed since the registration: its instance host is the excluded one.
    const isUpToDate =
      registeredScripts.length === ids.length &&
      registeredScripts.every((script) => script.excludeMatches?.join() === instanceHostPattern);
    if (isAllowed && isUpToDate) {
      return;
    }
    // Firefox rejects unregistering an id that is not registered.
    if (registeredIds.length > 0) {
      await browser.scripting.unregisterContentScripts({ ids: registeredIds });
    }
    if (isAllowed) {
      await browser.scripting.registerContentScripts(
        PASSKEY_CONTENT_SCRIPTS.map((script) => ({
          ...script,
          matches: PASSKEY_CONTENT_SCRIPT_MATCHES,
          excludeMatches: [instanceHostPattern],
          runAt: "document_start",
        })),
      );
      // Not awaited: a slow tab must hold neither the lock nor the caller (sign-in, the settings fetches).
      ReconcilePasskeyContentScriptsService.injectIntoOpenTabs(instanceHostPattern).catch(console.error);
    }
  }

  /**
   * The match pattern of the passbolt instance's host, which gets no passkey script: match patterns cannot tell ports
   * apart, so it covers the whole host.
   * @param {AccountEntity} account The user account.
   * @returns {string}
   * @private
   */
  static getInstanceHostPattern(account) {
    const domain = new URL(account.domain);
    return `${domain.protocol}//${domain.hostname}/*`;
  }

  /**
   * Whether the organisation lets passbolt serve passkeys, after the account storages.
   * @param {AccountEntity} account The user account.
   * @returns {Promise<boolean|null>} false when one condition is known to be off, true when both are known to be on,
   *   null otherwise.
   * @private
   */
  static async isAllowed(account) {
    const siteSettingsDto = await new SiteSettingsLocalStorage(account).getData();
    const resourceTypesDto = await new ResourceTypeLocalStorage(account).getData();
    const siteSettings = siteSettingsDto ? new SiteSettingsEntity(siteSettingsDto) : null;
    // The passkey resource types feature flag comes on top of the interception kill switch.
    const isAllowedBySiteSettings = siteSettings
      ? siteSettings.canIUse("passkeyResourceTypes") && siteSettings.isPasskeyInterceptionEnabled
      : null;
    const isPasskeyTypeEnabled = resourceTypesDto
      ? new ResourceTypesCollection(resourceTypesDto).hasOneWithSlug(RESOURCE_TYPE_V5_PASSKEY_SLUG)
      : null;
    if (isAllowedBySiteSettings === false || isPasskeyTypeEnabled === false) {
      return false;
    }
    return isAllowedBySiteSettings && isPasskeyTypeEnabled ? true : null;
  }

  /**
   * Inject the passkey scripts into the top frame of the tabs opened before they were registered, but those on the
   * passbolt instance's host. A tab that refuses them (restricted page, discarded tab) is skipped.
   * @param {string} instanceHostPattern The match pattern of the passbolt instance's host.
   * @returns {Promise<void>}
   * @private
   */
  static async injectIntoOpenTabs(instanceHostPattern) {
    const tabs = await browser.tabs.query({ url: PASSKEY_CONTENT_SCRIPT_MATCHES });
    const instanceTabIds = (await browser.tabs.query({ url: instanceHostPattern })).map((tab) => tab.id);
    const injections = tabs
      .filter((tab) => !instanceTabIds.includes(tab.id))
      .flatMap((tab) =>
        PASSKEY_CONTENT_SCRIPTS.map((script) =>
          browser.scripting.executeScript({
            target: { tabId: tab.id },
            files: script.js,
            world: script.world,
            injectImmediately: true,
          }),
        ),
      );
    await Promise.allSettled(injections);
  }
}

export default ReconcilePasskeyContentScriptsService;
