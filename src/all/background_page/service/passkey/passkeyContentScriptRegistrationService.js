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
].map((script) => ({
  ...script,
  matches: PASSKEY_CONTENT_SCRIPT_MATCHES,
  runAt: "document_start",
}));

/**
 * Registers the passkey bridge and hook as content scripts once an account signed in, so pages get nothing before.
 * The registration persists across browser restarts, an extension update removes it.
 */
class PasskeyContentScriptRegistrationService {
  /**
   * Register the passkey scripts unless both are registered. Never throws, so the caller's flow continues.
   * @returns {Promise<void>}
   */
  static async reconcile() {
    try {
      await navigator.locks.request(PASSKEY_CONTENT_SCRIPT_REGISTRATION_LOCK, () =>
        PasskeyContentScriptRegistrationService.apply(),
      );
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Register both scripts, replacing a partial registration.
   * @returns {Promise<void>}
   * @private
   */
  static async apply() {
    const ids = PASSKEY_CONTENT_SCRIPTS.map((script) => script.id);
    const registeredIds = (await browser.scripting.getRegisteredContentScripts({ ids })).map((script) => script.id);
    if (registeredIds.length === ids.length) {
      return;
    }
    // Firefox rejects unregistering an id that is not registered.
    if (registeredIds.length > 0) {
      await browser.scripting.unregisterContentScripts({ ids: registeredIds });
    }
    await browser.scripting.registerContentScripts(PASSKEY_CONTENT_SCRIPTS);
    // Not awaited: a slow tab must hold neither the lock nor the caller (sign-in).
    PasskeyContentScriptRegistrationService.injectIntoOpenTabs().catch(console.error);
  }

  /**
   * Inject the passkey scripts into the top frame of the tabs opened before they were registered. A tab that refuses
   * them (restricted page, discarded tab) is skipped.
   * @returns {Promise<void>}
   * @private
   */
  static async injectIntoOpenTabs() {
    const tabs = await browser.tabs.query({ url: PASSKEY_CONTENT_SCRIPT_MATCHES });
    const injections = tabs.flatMap((tab) =>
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

export default PasskeyContentScriptRegistrationService;
