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
import PortManager from "../all/background_page/sdk/port/portManager";
import { PasskeyBridgeEvents } from "../all/background_page/event/passkeyBridgeEvents";
import { PASSKEY_BRIDGE_PORT_NAME } from "../all/common/passkey/passkeyBridgeProtocol";
import SystemRequirementService from "../all/background_page/service/systemRequirementService/systemRequirementService";
import OnExtensionInstalledController from "../all/background_page/controller/extension/onExtensionInstalledController";
import TabService from "../all/background_page/service/tab/tabService";
import OnExtensionUpdateAvailableService from "../all/background_page/service/extension/onExtensionUpdateAvailableService";
import GlobalAlarmService from "../all/background_page/service/alarm/globalAlarmService";
import OnStartUpService from "../all/background_page/service/extension/onStartUpService";
import ToolbarService from "../all/background_page/service/toolbar/toolbarService";
import HandleOffscreenResponseService from "./serviceWorker/service/offscreen/handleOffscreenResponseService";

/**
 * Load all system requirement
 */
SystemRequirementService.get();

/**
 * Add listener on startup
 */
browser.runtime.onStartup.addListener(OnStartUpService.exec);

/**
 * On installed the extension, add first install in the url tab of setup or recover
 */
browser.runtime.onInstalled.addListener(OnExtensionInstalledController.exec);

/**
 * On update available of the extension, update it when the user is logout
 */
browser.runtime.onUpdateAvailable.addListener(OnExtensionUpdateAvailableService.exec);

/**
 * Add listener on any tab update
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
 * Handle offscreen responses.
 */
chrome.runtime.onMessage.addListener(HandleOffscreenResponseService.handleOffscreenResponse);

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
chrome.action.onClicked.addListener(ToolbarService.handleIconToolbarClicked);
