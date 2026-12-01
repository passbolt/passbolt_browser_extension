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
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import UserPassphraseRequiredError from "passbolt-styleguide/src/shared/error/userPassphraseRequiredError";
import { defaultPasskeyRequestDto } from "../../../common/passkey/passkeyBridgeProtocol.test.data";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyBridgeRequestEntity from "../../model/entity/passkey/passkeyBridgeRequestEntity";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import GetActiveAccountService from "../account/getActiveAccountService";
import GetOrFindResourcesService from "../resource/getOrFindResourcesService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";
import PreparePasskeyRequestService from "./preparePasskeyRequestService";
import PreparePendingPasskeyRequestService from "./preparePendingPasskeyRequestService";

describe("PreparePendingPasskeyRequestService", () => {
  const origin = "https://webauthn.io";
  let preparedRequest;

  /**
   * Prepare a request of the page.
   * @param {object} data Fields of the request to override.
   * @returns {Promise<object|null>}
   */
  const prepare = (data = {}) =>
    new PreparePendingPasskeyRequestService().prepare(
      origin,
      new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto({ mediation: "optional", ...data })),
    );

  beforeEach(() => {
    jest.restoreAllMocks();
    preparedRequest = {
      options: new PasskeyCredentialRequestOptionsEntity(defaultPasskeyCredentialRequestOptionsDto()),
      rpId: "example.com",
      clientDataJson: new Uint8Array(),
    };
    jest.spyOn(GetActiveAccountService, "get").mockResolvedValue(new AccountEntity(defaultAccountDto()));
    jest.spyOn(PreparePasskeyRequestService.prototype, "prepare").mockResolvedValue(preparedRequest);
    jest.spyOn(GetOrFindPasskeysService.prototype, "getOrFindByRpId").mockResolvedValue(new ResourcesCollection([]));
  });

  describe("::prepare", () => {
    it("should prepare a create request with the request the policy prepared from the origin", async () => {
      expect.assertions(3);
      const pendingRequest = await prepare({ requestType: "create", mediation: undefined });
      expect(PreparePasskeyRequestService.prototype.prepare).toHaveBeenCalledWith(
        origin,
        new PasskeyBridgeRequestEntity(defaultPasskeyRequestDto({ requestType: "create", mediation: undefined })),
      );
      expect(GetOrFindPasskeysService.prototype.getOrFindByRpId).not.toHaveBeenCalled();
      expect(pendingRequest).toStrictEqual({ requestType: "create", preparedRequest });
    });

    it("should prepare a get request with the passkeys the site accepts", async () => {
      expect.assertions(2);
      const passkeys = new ResourcesCollection([resourcePasskeyDto()]);
      GetOrFindPasskeysService.prototype.getOrFindByRpId.mockResolvedValue(passkeys);
      const pendingRequest = await prepare();
      expect(GetOrFindPasskeysService.prototype.getOrFindByRpId).toHaveBeenCalledWith(
        "example.com",
        preparedRequest.options.allowCredentialIds,
      );
      expect(pendingRequest).toStrictEqual({ requestType: "get", preparedRequest, passkeys });
    });

    it("should give no request when the user holds no passkey the site accepts", async () => {
      expect.assertions(1);
      await expect(prepare()).resolves.toBeNull();
    });

    it("should throw without prompting for the passphrase when the resources are not cached", async () => {
      expect.assertions(2);
      GetOrFindPasskeysService.prototype.getOrFindByRpId.mockRestore();
      const error = new UserPassphraseRequiredError();
      jest.spyOn(GetOrFindResourcesService.prototype, "getOrFindAll").mockRejectedValue(error);
      await expect(prepare()).rejects.toBe(error);
      expect(GetOrFindResourcesService.prototype.getOrFindAll).toHaveBeenCalledWith(null);
    });

    it.each([
      [
        "the policy refuses the request",
        () => PreparePasskeyRequestService.prototype.prepare,
        new PasskeyStepAsideError(),
      ],
      ["the account cannot be read", () => GetActiveAccountService.get, new Error("No account found.")],
    ])("should throw when %s", async (_, getMock, error) => {
      expect.assertions(1);
      getMock().mockRejectedValue(error);
      await expect(prepare()).rejects.toBe(error);
    });

    it("should throw when the account domain cannot be parsed", async () => {
      expect.assertions(1);
      GetActiveAccountService.get.mockResolvedValue(new AccountEntity(defaultAccountDto({ domain: "not a url" })));
      await expect(prepare()).rejects.toThrow();
    });
  });
});
