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
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import PreparePendingPasskeyRequestService from "../../service/passkey/preparePendingPasskeyRequestService";
import {
  defaultBridgeRequestClaimingOrigin,
  defaultBridgeSender,
  mockBridgePort,
  senderOnOrigin,
} from "../../event/passkeyBridgeEvents.test.data";

describe("PasskeyRequestController", () => {
  const pendingRequest = { requestType: "get", preparedRequest: {}, passkeys: [] };
  const userAnswer = { success: true, result: { action: "answer", credential: { id: "credential-id" } } };

  beforeEach(() => {
    jest.restoreAllMocks();
    PasskeyBridgePortService.openPortsByDocument = new Map();
    jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(PreparePendingPasskeyRequestService.prototype, "prepare").mockResolvedValue(pendingRequest);
    jest.spyOn(PendingPasskeyRequestService, "waitForUser").mockResolvedValue(userAnswer);
    jest.spyOn(PendingPasskeyRequestService, "hold").mockResolvedValue(userAnswer);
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
    it.each([
      ["create", undefined],
      ["get", "optional"],
      ["get", "required"],
      ["get", undefined],
    ])(
      "should answer a %s request of the mediation %s with what the user decides in QuickAccess",
      async (requestType, mediation) => {
        expect.assertions(3);
        const port = openPort();
        const answer = await new PasskeyRequestController(port).exec(
          defaultPasskeyRequestDto({ requestType, mediation }),
        );
        expect(PendingPasskeyRequestService.waitForUser).toHaveBeenCalledWith(port, pendingRequest);
        expect(PendingPasskeyRequestService.hold).not.toHaveBeenCalled();
        expect(answer).toBe(userAnswer);
      },
    );

    it("should hold a conditional get, without opening QuickAccess, until the user picks a passkey", async () => {
      expect.assertions(3);
      const port = openPort();
      const answer = await new PasskeyRequestController(port).exec(
        defaultPasskeyRequestDto({ mediation: "conditional" }),
      );
      expect(PendingPasskeyRequestService.hold).toHaveBeenCalledWith(port, pendingRequest);
      expect(PendingPasskeyRequestService.waitForUser).not.toHaveBeenCalled();
      expect(answer).toBe(userAnswer);
    });

    it("should step aside without showing anything when passbolt has nothing to ask the user", async () => {
      expect.assertions(3);
      PreparePendingPasskeyRequestService.prototype.prepare.mockResolvedValue(null);
      const answer = await new PasskeyRequestController(openPort()).exec(defaultPasskeyRequestDto());
      expect(PendingPasskeyRequestService.waitForUser).not.toHaveBeenCalled();
      expect(PendingPasskeyRequestService.hold).not.toHaveBeenCalled();
      expect(answer).toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should prepare the request with the sender's origin, never the message's claims", async () => {
      expect.assertions(1);
      const message = defaultBridgeRequestClaimingOrigin("https://bank.com");
      await new PasskeyRequestController(openPort()).exec(message);
      expect(PreparePendingPasskeyRequestService.prototype.prepare).toHaveBeenCalledWith(
        "https://webauthn.io",
        new PasskeyBridgeRequestEntity(message),
      );
    });

    it.each([
      ["a sender without origin", defaultPasskeyRequestDto(), defaultBridgeSender({ origin: undefined })],
      [
        "a sender on another origin than its url",
        defaultBridgeRequestClaimingOrigin("https://bank.com"),
        senderOnOrigin("https://webauthn.io", { origin: "https://bank.com" }),
      ],
      ["a message over 128 KiB", oversizedBridgeRequest(), defaultBridgeSender()],
    ])("should step aside without preparing the request on %s", async (_, message, sender) => {
      expect.assertions(2);
      const answer = await new PasskeyRequestController(openPort(sender)).exec(message);
      expect(PreparePendingPasskeyRequestService.prototype.prepare).not.toHaveBeenCalled();
      expect(answer).toStrictEqual(PASSKEY_STEP_ASIDE_ANSWER);
    });

    it("should prepare a message of exactly 128 KiB", async () => {
      expect.assertions(1);
      await new PasskeyRequestController(openPort()).exec(oversizedBridgeRequest(PASSKEY_MAX_REQUEST_SIZE));
      expect(PreparePendingPasskeyRequestService.prototype.prepare).toHaveBeenCalledTimes(1);
    });

    it("should refuse a request of an unknown type", async () => {
      expect.assertions(1);
      const controller = new PasskeyRequestController(openPort());
      await expect(controller.exec(defaultPasskeyRequestDto({ requestType: "store" }))).rejects.toThrow(
        EntityValidationError,
      );
    });

    it("should not answer a request passbolt may not serve", async () => {
      expect.assertions(2);
      const error = new PasskeyStepAsideError();
      PreparePendingPasskeyRequestService.prototype.prepare.mockRejectedValue(error);
      await expect(new PasskeyRequestController(openPort()).exec(defaultPasskeyRequestDto())).rejects.toBe(error);
      expect(PendingPasskeyRequestService.waitForUser).not.toHaveBeenCalled();
    });
  });

  describe("PasskeyRequestController::_exec", () => {
    it("should post the answer on the port, then close it", async () => {
      expect.assertions(2);
      const port = openPort();
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto());
      expect(port.postMessage).toHaveBeenCalledWith(userAnswer);
      expect(port.disconnect).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["get", "silent"],
      ["create", "silent"],
      ["create", "conditional"],
    ])(
      "should step aside from a %s request of the mediation %s a page forged, which passbolt does not serve",
      async (requestType, mediation) => {
        expect.assertions(3);
        const port = openPort();
        await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto({ requestType, mediation }));
        expect(PreparePendingPasskeyRequestService.prototype.prepare).not.toHaveBeenCalled();
        expect(PendingPasskeyRequestService.waitForUser).not.toHaveBeenCalled();
        expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
      },
    );

    it.each([
      ["the request is not well formed", () => {}, defaultPasskeyRequestDto({ requestType: "store" })],
      [
        "passbolt may not serve the request",
        () => PreparePendingPasskeyRequestService.prototype.prepare.mockRejectedValue(new PasskeyStepAsideError()),
      ],
      [
        "waiting for the user fails",
        () => PendingPasskeyRequestService.waitForUser.mockRejectedValue(new Error("Unexpected error.")),
      ],
    ])(
      "should step aside and close the port when %s",
      async (_, setUp, message = defaultPasskeyRequestDto({ mediation: "optional" })) => {
        expect.assertions(2);
        setUp();
        const port = openPort();
        await new PasskeyRequestController(port)._exec(message);
        expect(port.postMessage).toHaveBeenCalledWith(PASSKEY_STEP_ASIDE_ANSWER);
        expect(port.disconnect).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ["the request is prepared", () => PreparePendingPasskeyRequestService.prototype.prepare, pendingRequest, 0],
      ["the user is asked", () => PendingPasskeyRequestService.waitForUser, PASSKEY_STEP_ASIDE_ANSWER, 1],
    ])("should not answer when the bridge disconnects while %s", async (_, getMock, result, waitForUserCalls) => {
      expect.assertions(2);
      const port = openPort();
      getMock().mockImplementation(async () => {
        PasskeyBridgePortService.forgetPort(port);
        return result;
      });
      await new PasskeyRequestController(port)._exec(defaultPasskeyRequestDto({ mediation: "optional" }));
      expect(PendingPasskeyRequestService.waitForUser).toHaveBeenCalledTimes(waitForUserCalls);
      expect(port.postMessage).not.toHaveBeenCalled();
    });
  });
});
