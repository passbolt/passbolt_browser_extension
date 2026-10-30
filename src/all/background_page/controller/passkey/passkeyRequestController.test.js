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
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import PasskeyRequestController from "./passkeyRequestController";
import PasskeyBridgePortService from "../../service/passkey/passkeyBridgePortService";
import PasskeyBridgeRequestEntity from "../../model/entity/passkey/passkeyBridgeRequestEntity";
import { PASSKEY_MAX_REQUEST_SIZE, PASSKEY_STEP_ASIDE_ANSWER } from "../../../common/passkey/passkeyBridgeProtocol";
import {
  defaultPasskeyRequestDto,
  oversizedBridgeRequest,
} from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import GetActiveAccountService from "../../service/account/getActiveAccountService";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyRequestPolicyService from "../../service/passkey/passkeyRequestPolicyService";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import PendingPasskeyCreateService from "../../service/passkey/pendingPasskeyCreateService";
import PasskeyAuthenticatorService from "../../service/passkey/passkeyAuthenticatorService";
import {
  defaultBridgeRequestClaimingOrigin,
  defaultBridgeSender,
  mockBridgePort,
  senderOnOrigin,
} from "../../event/passkeyBridgeEvents.test.data";

describe("PasskeyRequestController", () => {
  const preparedRequest = { options: {}, rpId: "webauthn.io", clientDataJson: new Uint8Array() };

  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(GetActiveAccountService, "get").mockResolvedValue(new AccountEntity(defaultAccountDto()));
    jest.spyOn(PasskeyRequestPolicyService.prototype, "prepare").mockResolvedValue(preparedRequest);
    jest.spyOn(PasskeyRequestController.prototype, "answer");
  });

  /**
   * A port the background tracks as the open one of its document.
   * @param {object} sender The sender of the port.
   * @returns {object} The port.
   */
  const openPort = (sender = defaultBridgeSender()) => {
    const port = mockBridgePort(sender);
    PasskeyBridgePortService.replaceDocumentPort(port);
    return port;
  };

  describe("PasskeyRequestController::exec", () => {
    it("should step aside from a get request, so the browser answers it", async () => {
      expect.assertions(1);
      const answer = await new PasskeyRequestController(openPort()).exec(defaultPasskeyRequestDto());
      expect(answer).toStrictEqual({ success: true, result: { action: "step-aside" } });
    });

    it("should answer a create request with what the user decides in QuickAccess", async () => {
      expect.assertions(2);
      const userAnswer = { success: false, result: { name: "NotAllowedError" } };
      jest.spyOn(PendingPasskeyCreateService, "waitForUser").mockResolvedValue(userAnswer);
      const port = openPort();
      const answer = await new PasskeyRequestController(port).exec(
        defaultPasskeyRequestDto({ requestType: "create", mediation: undefined }),
      );
      expect(PendingPasskeyCreateService.waitForUser).toHaveBeenCalledWith(port, preparedRequest);
      expect(answer).toBe(userAnswer);
    });

    it.each(["silent", "conditional"])(
      "should wait for the user's consent in QuickAccess on a %s create a page forged",
      async (mediation) => {
        expect.assertions(2);
        jest.spyOn(PendingPasskeyCreateService, "waitForUser").mockResolvedValue(PASSKEY_STEP_ASIDE_ANSWER);
        jest.spyOn(PasskeyAuthenticatorService, "makeCredential");
        await new PasskeyRequestController(openPort()).exec(
          defaultPasskeyRequestDto({ requestType: "create", mediation: mediation }),
        );
        expect(PendingPasskeyCreateService.waitForUser).toHaveBeenCalledTimes(1);
        expect(PasskeyAuthenticatorService.makeCredential).not.toHaveBeenCalled();
      },
    );

    it("should answer the top frame with the request the policy prepared from the sender's origin", async () => {
      expect.assertions(2);
      await new PasskeyRequestController(openPort()).exec(defaultPasskeyRequestDto());
      expect(PasskeyRequestPolicyService.prototype.prepare).toHaveBeenCalledWith(
        "https://webauthn.io",
        new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto()),
      );
      expect(PasskeyRequestController.prototype.answer).toHaveBeenCalledWith(
        new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto()),
        preparedRequest,
      );
    });

    it("should step aside without reading the account when the sender has no origin", async () => {
      expect.assertions(2);
      const port = openPort(defaultBridgeSender({ origin: undefined }));
      const answer = await new PasskeyRequestController(port).exec(defaultPasskeyRequestDto());
      expect(GetActiveAccountService.get).not.toHaveBeenCalled();
      expect(answer).toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should give the policy the sender's origin, never the message's claims", async () => {
      expect.assertions(1);
      const controller = new PasskeyRequestController(openPort());
      await controller.exec(defaultBridgeRequestClaimingOrigin("https://bank.com"));
      expect(PasskeyRequestPolicyService.prototype.prepare.mock.calls[0][0]).toBe("https://webauthn.io");
    });

    it("should not answer a request the policy refuses", async () => {
      expect.assertions(2);
      const error = new PasskeyStepAsideError();
      PasskeyRequestPolicyService.prototype.prepare.mockRejectedValue(error);
      await expect(new PasskeyRequestController(openPort()).exec(defaultPasskeyRequestDto())).rejects.toBe(error);
      expect(PasskeyRequestController.prototype.answer).not.toHaveBeenCalled();
    });

    it.each([
      [
        "a sender on another origin than its url",
        defaultBridgeRequestClaimingOrigin("https://bank.com"),
        senderOnOrigin("https://webauthn.io", { origin: "https://bank.com" }),
      ],
      ["a message over 128 KiB", oversizedBridgeRequest(), defaultBridgeSender()],
    ])("should step aside without answering on %s", async (_, message, sender) => {
      expect.assertions(2);
      const answer = await new PasskeyRequestController(openPort(sender)).exec(message);
      expect(PasskeyRequestController.prototype.answer).not.toHaveBeenCalled();
      expect(answer).toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should answer a message of exactly 128 KiB", async () => {
      expect.assertions(1);
      await new PasskeyRequestController(openPort()).exec(oversizedBridgeRequest(PASSKEY_MAX_REQUEST_SIZE));
      expect(PasskeyRequestController.prototype.answer).toHaveBeenCalledTimes(1);
    });

    it("should refuse a request of an unknown type", async () => {
      expect.assertions(1);
      const controller = new PasskeyRequestController(openPort());
      await expect(controller.exec(defaultPasskeyRequestDto({ requestType: "store" }))).rejects.toThrow(
        EntityValidationError,
      );
    });
  });

  describe("PasskeyRequestController::_exec", () => {
    it("should post the answer on the port, then close it", async () => {
      expect.assertions(2);
      const port = openPort();
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto());
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the request is not well formed", null, defaultPasskeyRequestDto({ requestType: "store" })],
      ["the account cannot be read", () => Promise.reject(new Error("No account found."))],
      [
        "the account domain cannot be parsed",
        async () => new AccountEntity(defaultAccountDto({ domain: "not a url" })),
      ],
    ])("should step aside and close the port when %s", async (_, getAccount, message = defaultPasskeyRequestDto()) => {
      expect.assertions(2);
      if (getAccount) {
        GetActiveAccountService.get.mockImplementation(getAccount);
      }
      const port = openPort();
      await new PasskeyRequestController(port)._exec(message);
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should step aside and close the port when the policy refuses the request", async () => {
      expect.assertions(2);
      PasskeyRequestPolicyService.prototype.prepare.mockRejectedValue(new PasskeyStepAsideError());
      const port = openPort();
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto());
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it("should step aside and close the port when the answer fails", async () => {
      expect.assertions(2);
      PasskeyRequestController.prototype.answer.mockRejectedValue(new Error("Unexpected error."));
      const port = openPort();
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto());
      expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the account is read", () => GetActiveAccountService.get, () => new AccountEntity(defaultAccountDto()), 0],
      ["the answer is worked on", () => PasskeyRequestController.prototype.answer, () => PASSKEY_STEP_ASIDE_ANSWER, 1],
    ])("should not answer when the bridge disconnects while %s", async (_, getMock, result, answerCalls) => {
      expect.assertions(2);
      const port = openPort();
      getMock().mockImplementation(async () => {
        PasskeyBridgePortService.forgetPort(port);
        return result();
      });
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto());
      expect(PasskeyRequestController.prototype.answer).toHaveBeenCalledTimes(answerCalls);
      expect(port.postMessage).not.toHaveBeenCalled();
    });
  });
});
