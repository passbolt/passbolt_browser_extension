/**
 * Background script
 *
 * @copyright (c) 2017 Passbolt SARL
 * @licence GNU Affero General Public License http://www.gnu.org/licenses/agpl-3.0.en.html
 */
import PortManager from "./sdk/port/portManager";
import { PasskeyBridgeEvents } from "./event/passkeyBridgeEvents";
import { PASSKEY_BRIDGE_PORT_NAME } from "../common/passkey/passkeyBridgeProtocol";
import SystemRequirementService from "./service/systemRequirementService/systemRequirementService";
import OnExtensionInstalledController from "./controller/extension/onExtensionInstalledController";
import TabService from "./service/tab/tabService";
import OnExtensionUpdateAvailableService from "./service/extension/onExtensionUpdateAvailableService";
import GlobalAlarmService from "./service/alarm/globalAlarmService";
import OnStartUpService from "./service/extension/onStartUpService";
import ToolbarService from "./service/toolbar/toolbarService";
import User from "./model/user";

const main = async () => {
  /**
   * Load all system requirement
   */
  await SystemRequirementService.get();

  const user = User.getInstance();
  if (user.isValid()) {
    /*
     * Use for Edge mainly as 'openPopup' does not work (see ToolbarService.handleIconToolbarClicked).
     * When browser started, it avoids users to click twice on the QA icon to show it.
     */
    ToolbarService.setQuickaccessPopup();
  }
};

main();

/**
 * On installed the extension, add first install in the url tab of setup or recover
 */
browser.runtime.onInstalled.addListener(OnExtensionInstalledController.exec);

/**
 * On update available of the extension, update it when the user is logout
 */
browser.runtime.onUpdateAvailable.addListener(OnExtensionUpdateAvailableService.exec);

/**
 * Add listener on startup
 */
browser.runtime.onStartup.addListener(OnStartUpService.exec);

/**
 * Add listener on tab updated
 */
browser.tabs.onUpdated.addListener(TabService.exec);

/**
 * Add listener on connect port
 */
PortManager.registerDirectPort(PASSKEY_BRIDGE_PORT_NAME, PasskeyBridgeEvents.listen);
browser.runtime.onConnect.addListener(PortManager.onPortConnect);

/**
 * Add listener on tabs on removed
 */
browser.tabs.onRemoved.addListener(PortManager.onTabRemoved);

/**
 * Ensures the top-level alarm handler is not triggered twice
 */
browser.alarms.onAlarm.removeListener(GlobalAlarmService.exec);

/**
 * Add a top-level alarm handler.
 */
browser.alarms.onAlarm.addListener(GlobalAlarmService.exec);

/**
 * Handle the toolbar icon indicator
 */
browser.tabs.onUpdated.addListener(ToolbarService.handleTabUpdated);

/**
 * Handle the toolbar icon indicator
 */
browser.tabs.onActivated.addListener(ToolbarService.handleTabActivated);

/**
 * Handle the toolbar icon indicator
 */
browser.windows.onFocusChanged.addListener(ToolbarService.handleWindowFocusChanged);

/**
 * Handle click on the toolbar icon
 * This handler is called only when the popup URL of the QA is not defined.
 */
browser.browserAction.onClicked.addListener(ToolbarService.handleIconToolbarClicked);
