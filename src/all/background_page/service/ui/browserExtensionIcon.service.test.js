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
 * @since         5.19.0
 */
import { BrowserExtensionIconService } from "./browserExtensionIcon.service";

const ICONS_PATH = "/webAccessibleResources/img/icons";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("BrowserExtensionIconService", () => {
  describe("BrowserExtensionIconService::setIndicator", () => {
    it("displays the draft indicator when a password draft is waiting to be saved", () => {
      expect.assertions(1);
      BrowserExtensionIconService.setIndicator({ suggestedResourcesCount: 0, hasPasswordDraft: true });
      expect(browser.action.setIcon).toHaveBeenCalledWith({
        path: { 32: `${ICONS_PATH}/icon-32-badge-attention.png` },
      });
    });

    it("displays the draft indicator over the count of suggested resources", () => {
      expect.assertions(1);
      BrowserExtensionIconService.setIndicator({ suggestedResourcesCount: 3, hasPasswordDraft: true });
      expect(browser.action.setIcon).toHaveBeenCalledWith({
        path: { 32: `${ICONS_PATH}/icon-32-badge-attention.png` },
      });
    });

    it.each([1, 2, 3, 4, 5])("displays the count of suggested resources: %s", (count) => {
      expect.assertions(1);
      BrowserExtensionIconService.setIndicator({ suggestedResourcesCount: count, hasPasswordDraft: false });
      expect(browser.action.setIcon).toHaveBeenCalledWith({ path: { 32: `${ICONS_PATH}/icon-32-badge-${count}.png` } });
    });

    it("displays 5+ when more than 5 resources are suggested", () => {
      expect.assertions(1);
      BrowserExtensionIconService.setIndicator({ suggestedResourcesCount: 6, hasPasswordDraft: false });
      expect(browser.action.setIcon).toHaveBeenCalledWith({ path: { 32: `${ICONS_PATH}/icon-32-badge-5+.png` } });
    });

    it("displays the default icon when there is nothing to indicate", () => {
      expect.assertions(1);
      BrowserExtensionIconService.setIndicator({ suggestedResourcesCount: 0, hasPasswordDraft: false });
      expect(browser.action.setIcon).toHaveBeenCalledWith({ path: { 32: `${ICONS_PATH}/icon-32.png` } });
    });
  });

  describe("BrowserExtensionIconService::setSuggestedResourcesCount", () => {
    it("displays the count of suggested resources without the draft indicator", () => {
      expect.assertions(1);
      BrowserExtensionIconService.setSuggestedResourcesCount(2);
      expect(browser.action.setIcon).toHaveBeenCalledWith({ path: { 32: `${ICONS_PATH}/icon-32-badge-2.png` } });
    });
  });
});
