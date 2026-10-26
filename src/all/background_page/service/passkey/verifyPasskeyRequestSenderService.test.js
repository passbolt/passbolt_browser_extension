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
import VerifyPasskeyRequestSenderService from "./verifyPasskeyRequestSenderService";
import { defaultBridgeSender, senderOnOrigin } from "../../event/passkeyBridgeEvents.test.data";

describe("VerifyPasskeyRequestSenderService", () => {
  describe("VerifyPasskeyRequestSenderService::getVerifiedOrigin", () => {
    it.each([
      ["a top frame on https", defaultBridgeSender()],
      ["an active document", defaultBridgeSender({ documentLifecycle: "active" })],
      ["http on localhost", senderOnOrigin("http://localhost:8080")],
      ["http on 127.0.0.1", senderOnOrigin("http://127.0.0.1")],
    ])("should give the origin of %s", (_, sender) => {
      expect.assertions(1);
      expect(VerifyPasskeyRequestSenderService.getVerifiedOrigin(sender)).toBe(sender.origin);
    });

    it.each([
      ["no tab", defaultBridgeSender({ tab: undefined })],
      ["a tab id that is not an integer", defaultBridgeSender({ tab: { id: "42", url: "https://webauthn.io/" } })],
      ["a sub frame on the origin of its tab", defaultBridgeSender({ frameId: 3, url: "https://webauthn.io/frame" })],
      [
        "a sub frame on another origin than its tab",
        defaultBridgeSender({ frameId: 3, url: "https://idp.example/", origin: "https://idp.example" }),
      ],
      ["no frame id", defaultBridgeSender({ frameId: undefined })],
      ["a frame id that is not an integer", defaultBridgeSender({ frameId: "0" })],
      ["a prerendered document", defaultBridgeSender({ documentLifecycle: "prerender" })],
      ["a cached document", defaultBridgeSender({ documentLifecycle: "cached" })],
      ["no origin", defaultBridgeSender({ origin: undefined })],
      ["an opaque origin", defaultBridgeSender({ origin: "null" })],
      ["an origin that is not its url's", defaultBridgeSender({ origin: "https://bank.com" })],
      [
        "an origin of its tab but not of its url",
        defaultBridgeSender({ origin: "https://bank.com", tab: { id: 42, url: "https://bank.com/" } }),
      ],
      ["a url that cannot be parsed", defaultBridgeSender({ url: "not a url" })],
      ["plain http on another host", senderOnOrigin("http://webauthn.io")],
      ["plain http on an IP address", senderOnOrigin("http://192.168.1.10")],
      ["plain http on a host that only starts like localhost", senderOnOrigin("http://localhost.example")],
      ["ftp", senderOnOrigin("ftp://webauthn.io")],
    ])("should give no origin for %s", (_, sender) => {
      expect.assertions(1);
      expect(VerifyPasskeyRequestSenderService.getVerifiedOrigin(sender)).toBeNull();
    });
  });
});
