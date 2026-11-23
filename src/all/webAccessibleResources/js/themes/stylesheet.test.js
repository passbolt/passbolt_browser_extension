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

import { Stylesheet } from "./stylesheet";
import themes from "passbolt-styleguide/build/css/themes/themes.json";

global.document = { querySelector: () => null };
window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });

describe("Stylesheet", () => {
  describe("::isValidTheme", () => {
    it("should accept every theme of the styleguide", () => {
      expect.assertions(themes.length);
      const stylesheet = new Stylesheet();
      themes.forEach((theme) => expect(stylesheet.isValidTheme(theme)).toBe(true));
    });

    it("should reject a theme unknown to the styleguide", () => {
      expect.assertions(1);
      const stylesheet = new Stylesheet();
      expect(stylesheet.isValidTheme("foo")).toBe(false);
    });
  });
});
