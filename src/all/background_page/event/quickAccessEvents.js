/**
 * Quick access events
 *
 * @copyright (c) 2019 Passbolt SA
 * @licence GNU Affero General Public License http://www.gnu.org/licenses/agpl-3.0.en.html
 */
import BrowserTabService from "../service/ui/browserTab.service";
import i18n from "../sdk/i18n";
import FindRbacMeController from "../controller/rbac/findRbacMeController";
import GetOrFindLoggedInUserController from "../controller/user/getOrFindLoggedInUserController";
import GetOrFindPasswordPoliciesController from "../controller/passwordPolicies/getOrFindPasswordPoliciesController";
import AutofillController from "../controller/autofill/AutofillController";
import GetOrFindPasswordExpirySettingsController from "../controller/passwordExpiry/getOrFindPasswordExpirySettingsController";
import GetOrFindMetadataTypesController from "../controller/metadata/getMetadataTypesSettingsController";
import CopyToClipboardController from "../controller/clipboard/copyToClipboardController";
import CopyTemporarilyToClipboardController from "../controller/clipboard/copyTemporarilyToClipboardController";
import PrepareResourceController from "../controller/quickaccess/prepareResourceController";
import ConsumeInProgressCreationResourceController from "../controller/quickaccess/consumeInProgressCreationResourceController";
import GetOrFindMetadataKeysSettingsController from "../controller/metadata/getOrFindMetadataKeysSettingsController";
import GetOrFindOfflineSettingsController from "../controller/offline/getOrFindOfflineSettingsController";
import AuthLocalLogoutController from "../controller/auth/authLocalLogoutController";
import AuthLoginOfflineController from "../controller/auth/authLoginOfflineController";
import FindAndUpdateResourcesLocalStorageFromOPFSController from "../controller/resourceLocalStorage/findAndUpdateResourcesLocalStorageFromOPFSController";
import FindSecretByResourceIdFromOPFSController from "../controller/secret/findSecretByResourceIdFromOPFSController";
import GetSessionTimestampsController from "../controller/sessionTimestamps/getSessionTimestampsController";
import GetPasswordDraftsController from "../controller/quickaccess/getPasswordDraftsController";
import GetPasswordDraftForSaveController from "../controller/quickaccess/getPasswordDraftForSaveController";
import RemovePasswordDraftController from "../controller/quickaccess/removePasswordDraftController";

/**
 * Listens to the quickaccess application events
 * @param {Worker} worker
 * @param {ApiClientOptions} apiClientOptions the api client options
 * @param {AccountEntity} account the user account
 */
const listen = function (worker, apiClientOptions, account) {
  /*
   * Use a resource on the current tab.
   *
   * @listens passbolt.quickaccess.use-resource-on-current-tab
   * @param requestId {uuid} The request identifier
   * @param resourceId {uuid} The resource identifier
   */
  worker.port.on("passbolt.quickaccess.use-resource-on-current-tab", async (requestId, resourceId, tabId) => {
    let tab;
    if (!worker.port) {
      const err = new Error(i18n.t("Inactive worker on the page."));
      worker.port.emit(requestId, "ERROR", err);
    }
    try {
      tab = tabId ? await BrowserTabService.getById(tabId) : await BrowserTabService.getCurrent(); // Code to get browser's tab
      if (!tab) {
        const err = new Error(i18n.t("Autofill failed. Could not find the active tab."));
        worker.port.emit(requestId, "ERROR", err);
      }
    } catch (error) {
      worker.port.emit(requestId, "ERROR", error);
    }
    const autofillController = new AutofillController(worker, requestId, apiClientOptions, account);
    await autofillController._exec(resourceId, tab.id);
  });

  /*
   * Prepare to create a new resource.
   *
   * @listens passbolt.resources.prepare-create
   * @param requestId {uuid} The request identifier
   * @param tabId {string} The tab id
   */
  worker.port.on("passbolt.quickaccess.prepare-resource", async (requestId, tabId) => {
    const controller = new PrepareResourceController(worker, requestId);
    await controller._exec(tabId);
  });

  /*
   * Prepare to auto-save a new resource.
   *
   * @listens passbolt.resources.prepare-autosave
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.quickaccess.prepare-autosave", async (requestId) => {
    const controller = new ConsumeInProgressCreationResourceController(worker, requestId);
    await controller._exec();
  });

  /*
   * Update the quickacess window height
   *
   * @listens passbolt.quickaccess.update-window-height
   * @param height {int} the height to apply
   */
  worker.port.on("passbolt.quickaccess.update-window-height", async (height) => {
    try {
      const quickAccessTab = await BrowserTabService.getById(worker.tab.id);
      browser.windows.update(quickAccessTab.windowId, { height: height + 30 });
    } catch (error) {
      console.error(error);
    }
  });

  /*
   * Find the logged in user
   *
   * @listens passbolt.users.find-logged-in-user
   * @param requestId {uuid} The request identifier
   * @param refreshCache {bool} (Optional) Default false. Should request the API and refresh the cache.
   */
  worker.port.on("passbolt.users.find-logged-in-user", async (requestId, refreshCache = false) => {
    const controller = new GetOrFindLoggedInUserController(worker, requestId, apiClientOptions, account);
    await controller._exec(refreshCache);
  });

  /*
   * ==================================================================================
   *  Role based control action
   * ==================================================================================
   */

  worker.port.on("passbolt.rbacs.find-me", async (requestId, name) => {
    const controller = new FindRbacMeController(worker, requestId, apiClientOptions, account);
    await controller._exec(name);
  });

  /*
   * ==================================================================================
   *  Password policies events.
   * ==================================================================================
   */

  worker.port.on("passbolt.password-policies.get", async (requestId) => {
    const controller = new GetOrFindPasswordPoliciesController(worker, requestId, account, apiClientOptions);
    await controller._exec();
  });

  worker.port.on("passbolt.password-expiry.get-or-find", async (requestId, refreshCache = false) => {
    const controller = new GetOrFindPasswordExpirySettingsController(worker, requestId, account, apiClientOptions);
    await controller._exec(refreshCache);
  });

  /*
   * ==================================================================================
   *  Metadata events.
   * ==================================================================================
   */

  /*
   * Get or find metadata types settings.
   *
   * @listens passbolt.metadata.get-or-find-metadata-types-settings
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.metadata.get-or-find-metadata-types-settings", async (requestId) => {
    const controller = new GetOrFindMetadataTypesController(worker, requestId, apiClientOptions, account);
    await controller._exec();
  });

  /*
   * Get or find metadata keys settings.
   *
   * @listens passbolt.metadata.get-or-find-metadata-keys-settings
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.metadata.get-or-find-metadata-keys-settings", async (requestId) => {
    const controller = new GetOrFindMetadataKeysSettingsController(worker, requestId, apiClientOptions, account);
    await controller._exec();
  });

  /*
   * ==================================================================================
   *  Clipboard events.
   * ==================================================================================
   */

  /**
   * Copies the given content into the clipboard and clear any clipboard flush alarms.
   *
   * @listens assbolt.clipboard.copy
   * @param {string} requestId The request identifier
   * @param {string} text the content to copy
   */
  worker.port.on("passbolt.clipboard.copy", async (requestId, text) => {
    const clipboardController = new CopyToClipboardController(worker, requestId);
    await clipboardController._exec(text);
  });

  /**
   * Copies temporarily the given content into the clipboard and set a clipboard flush alarm.
   *
   * @listens assbolt.clipboard.copy-temporarily
   * @param {string} requestId The request identifier
   * @param {string} text the content to copy
   */
  worker.port.on("passbolt.clipboard.copy-temporarily", async (requestId, text) => {
    const clipboardController = new CopyTemporarilyToClipboardController(worker, requestId);
    await clipboardController._exec(text);
  });

  /*
   * ==================================================================================
   *  Offline events.
   * ==================================================================================
   */

  /*
   * Get or find offline settings.
   *
   * QuickAccess now relies on OfflineSettingsLocalStorageContext
   * that fetches offline settings through passbolt.offline.get-or-find-settings
   * for Server not available paths
   *
   * @listens passbolt.offline.get-or-find-settings
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.offline.get-or-find-settings", async (requestId) => {
    const controller = new GetOrFindOfflineSettingsController(worker, requestId, apiClientOptions, account);
    await controller._exec();
  });

  /*
   * Get the session timestamps (last_logged_in, last_seen_online).
   *
   * @listens passbolt.session-timestamps.get
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.session-timestamps.get", async (requestId) => {
    const controller = new GetSessionTimestampsController(worker, requestId, account);
    await controller._exec();
  });

  /**
   * Local Logout when user was signed-in
   * but the server is now unavailable
   *
   * @listens passbolt.auth.logout-local
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.auth.local-logout", async (requestId) => {
    const controller = new AuthLocalLogoutController(worker, requestId, apiClientOptions, account);
    await controller._exec();
  });

  /*
   * Attempt to login the current user in offline mode.
   *
   * @listens passbolt.auth.login-offline
   * @param requestId {uuid} The request identifier
   * @param passphrase {string} The passphrase to decrypt the private key
   * @param sessionDuration {number} the chosen session duration in seconds
   */
  worker.port.on("passbolt.auth.login-offline", async (requestId, passphrase, rememberMe) => {
    const controller = new AuthLoginOfflineController(worker, requestId, apiClientOptions, account);
    await controller._exec(passphrase, rememberMe);
  });

  /*
   * Find and update resources local storage from offline storage.
   *
   * @listens passbolt.offline.resources-update-local-storage
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.offline.resources-update-local-storage", async (requestId) => {
    const controller = new FindAndUpdateResourcesLocalStorageFromOPFSController(
      worker,
      requestId,
      apiClientOptions,
      account,
    );
    await controller._exec();
  });

  /*
   * Find secret by resource id storage from offline storage.
   *
   * @listens passbolt.offline.resources-update-local-storage
   * @param requestId {uuid} The request identifier
   * @param resourceId {uuid} The resource id
   */
  worker.port.on("passbolt.offline.find-secret-by-resource-id", async (requestId, resourceId) => {
    const controller = new FindSecretByResourceIdFromOPFSController(worker, requestId, apiClientOptions, account);
    await controller._exec(resourceId);
  });

  /*
   * Get all the password drafts.
   *
   * @listens passbolt.quickaccess.get-password-drafts
   * @param requestId {uuid} The request identifier
   */
  worker.port.on("passbolt.quickaccess.get-password-drafts", async (requestId) => {
    const controller = new GetPasswordDraftsController(worker, requestId, account);
    await controller._exec();
  });

  /*
   * Get a password draft decrypted, to save it.
   *
   * @listens passbolt.quickaccess.get-password-draft-for-save
   * @param requestId {uuid} The request identifier
   * @param passwordDraftId {uuid} The password draft identifier
   */
  worker.port.on("passbolt.quickaccess.get-password-draft-for-save", async (requestId, passwordDraftId) => {
    const controller = new GetPasswordDraftForSaveController(worker, requestId, account);
    await controller._exec(passwordDraftId);
  });

  /*
   * Remove a password draft, once saved or dismissed.
   *
   * @listens passbolt.quickaccess.remove-password-draft
   * @param requestId {uuid} The request identifier
   * @param passwordDraftId {uuid} The password draft identifier
   */
  worker.port.on("passbolt.quickaccess.remove-password-draft", async (requestId, passwordDraftId) => {
    const controller = new RemovePasswordDraftController(worker, requestId, account);
    await controller._exec(passwordDraftId);
  });
};

export const QuickAccessEvents = { listen };
