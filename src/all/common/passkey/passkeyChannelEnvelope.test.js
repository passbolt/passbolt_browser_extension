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
import PasskeyChannelEnvelope from "./passkeyChannelEnvelope";
import { PASSKEY_CHANNEL_EVENT, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER } from "./passkeyBridgeProtocol";

describe("PasskeyChannelEnvelope", () => {
  describe("::build", () => {
    it("should build a successful message without payload by default", () => {
      expect.assertions(1);
      expect(PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.TAKEN)).toStrictEqual({
        messageId: "1",
        event: PASSKEY_CHANNEL_EVENT.TAKEN,
        success: true,
        error: null,
        data: null,
      });
    });

    it("should build a message from the fields of an answer", () => {
      expect.assertions(1);
      const envelope = PasskeyChannelEnvelope.build(
        "1",
        PASSKEY_CHANNEL_EVENT.ANSWER,
        PASSKEY_CHANNEL_STEP_ASIDE_ANSWER,
      );
      expect(envelope).toStrictEqual({
        messageId: "1",
        event: PASSKEY_CHANNEL_EVENT.ANSWER,
        success: false,
        error: { name: "StepAside" },
        data: null,
      });
    });
  });

  describe("::isValid", () => {
    it.each([
      ["without payload", PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.CANCEL)],
      [
        "with a payload",
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.GET, { data: { requestType: "get" } }),
      ],
      [
        "with an error",
        PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.ANSWER, PASSKEY_CHANNEL_STEP_ASIDE_ANSWER),
      ],
    ])("should accept a message %s", (_, message) => {
      expect.assertions(1);
      expect(PasskeyChannelEnvelope.isValid(message)).toBe(true);
    });

    it.each([
      ["no object", "passbolt.webauthn.get"],
      ["null", null],
      ["an array", []],
      ["no message id", { messageId: undefined }],
      ["an empty message id", { messageId: "" }],
      ["a message id that is not a string", { messageId: 1 }],
      ["an unknown event", { event: "passbolt.passkey.request" }],
      ["a success that is not a boolean", { success: "true" }],
      ["an error without a name", { success: false, error: {} }],
      ["an error whose name is not a string", { success: false, error: { name: 1 } }],
      ["a payload that is an array", { data: [] }],
      ["a payload that is not an object", { data: "get" }],
    ])("should refuse %s", (_, override) => {
      expect.assertions(1);
      const message =
        override === null || typeof override !== "object" || Array.isArray(override)
          ? override
          : { ...PasskeyChannelEnvelope.build("1", PASSKEY_CHANNEL_EVENT.GET), ...override };
      expect(PasskeyChannelEnvelope.isValid(message)).toBe(false);
    });
  });
});
