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
 * @since         3.6.0
 */

import "./mocks/mockWebExtensionPolyfill";
import "./mocks/mockJsDomPolyfill";
import browser from "../src/all/common/polyfill/browserPolyfill";
import "./mocks/mockTextEncoder";
import "./mocks/mockCryptoKey";
import "./matchers/extendExpect";
import MockNavigatorLocks from "./mocks/mockNavigatorLocks";
import MockNavigatorClipboard from "./mocks/mockNavigatorClipboard";
import SiteSettingsRuntimeCache from "../src/all/background_page/service/siteSettings/siteSettingsRuntimeCache";
import SiteSettingsLocalStorage from "../src/all/background_page/service/local_storage/siteSettingsLocalStorage";
import { Config } from "../src/all/background_page/model/config";
import Keyring from "../src/all/background_page/model/keyring";
import ResourceLocalStorage from "../src/all/background_page/service/local_storage/resourceLocalStorage";
import FolderLocalStorage from "../src/all/background_page/service/local_storage/folderLocalStorage";
import mockedI18n from "./overrides/i18n";
import I18n from "../src/all/background_page/sdk/i18n";
import GroupLocalStorage from "../src/all/background_page/service/local_storage/groupLocalStorage";
import AccountLocalStorage from "../src/all/background_page/service/local_storage/accountLocalStorage";
import MockDirectoryHandle from "./mocks/mockDirectoryHandle";

//mocking i18n avoids some errors like `Error: connect ECONNREFUSED 127.0.0.1:80` in the console while running tests
jest.mock("../src/all/background_page/sdk/i18n");
I18n.init = mockedI18n.init;
I18n.initWithDefaultLocale = mockedI18n.initWithDefaultLocale;
I18n.t = mockedI18n.t;

// hides all the messages from Log
jest.mock("../src/all/background_page/model/log.js");

global.console = {
  ...console,
  debug: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
};
if (!global.navigator) {
  global.navigator = {};
}
if (!global.navigator.locks) {
  global.navigator.locks = new MockNavigatorLocks();
}
if (!global.navigator.clipboard) {
  global.navigator.clipboard = new MockNavigatorClipboard();
}
if (!global.storage?.getDirectory) {
  const directoryHandle = new MockDirectoryHandle("");
  Object.defineProperty(global.navigator, "storage", {
    configurable: true,
    writable: true,
    value: {
      getDirectory: () => directoryHandle,
    },
  });
}

/*
 * quick polyfill for jest to have stucturedClone function defined
 * if it's not defined, it is set to a function that returns the given object itself
 */
if (!global.structuredClone) {
  global.structuredClone = (object) => object;
}

beforeEach(async () => {
  // Before each test, ensure a new copy of the browser API is made available in the global scope.
  global.browser = browser;
  global.chrome = browser;
  // Flush the local storage
  await browser.storage.local.clear();
  // Flush the session storage
  await browser.storage.session.clear();
  // Flush caches
  SiteSettingsRuntimeCache.flushAll();
  SiteSettingsLocalStorage._runtimeCachedData = {};
  ResourceLocalStorage.flush();
  FolderLocalStorage.flush();
  GroupLocalStorage._runtimeCachedData = {};
  AccountLocalStorage.flushCache();
  Config.flush();
  const keyring = new Keyring();
  keyring.flush(Keyring.PUBLIC);
  keyring.flush(Keyring.PRIVATE);
});

// force navigator to be considered online
navigator.onLine = true;
