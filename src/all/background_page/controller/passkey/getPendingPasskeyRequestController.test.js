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
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import PendingPasskeyRequestService from "../../service/passkey/pendingPasskeyRequestService";
import GetPendingPasskeyRequestController from "./getPendingPasskeyRequestController";

describe("GetPendingPasskeyRequestController", () => {
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  describe("::exec", () => {
    it("should give the verified rp id, the names the site wrote and the PRF support", async () => {
      expect.assertions(2);
      const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto());
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = await new GetPendingPasskeyRequestController({}, "request-id").exec(pendingRequestId);
      expect(PendingPasskeyRequestService.get).toHaveBeenCalledWith(pendingRequestId);
      expect(result).toStrictEqual({
        rp_id: "example.com",
        name: "Example",
        user_name: "ada@example.com",
        prf_support: true,
      });
    });

    it("should truncate the names the site wrote", async () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "a".repeat(300) } }),
      );
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = await new GetPendingPasskeyRequestController({}, "request-id").exec(pendingRequestId);
      expect(result.name).toHaveLength(255);
    });

    it("should give the name the passkey will be saved with when the site gives none", async () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "" } }),
      );
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = await new GetPendingPasskeyRequestController({}, "request-id").exec(pendingRequestId);
      expect(result.name).toStrictEqual("example.com");
    });

    it("should give the verified rp id and the name and username of the passkeys the user can pick", async () => {
      expect.assertions(1);
      const passkey = resourcePasskeyDto();
      const options = new PasskeyCredentialRequestOptionsEntity(defaultPasskeyCredentialRequestOptionsDto());
      jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({
        requestType: "get",
        preparedRequest: { options, rpId: "example.com" },
        passkeys: new ResourcesCollection([passkey]),
      });
      const result = await new GetPendingPasskeyRequestController({}, "request-id").exec(pendingRequestId);
      expect(result).toStrictEqual({
        rp_id: "example.com",
        passkeys: [{ id: passkey.id, name: passkey.metadata.name, username: passkey.metadata.username }],
      });
    });

    it("should refuse when no request waits under the id", async () => {
      expect.assertions(1);
      await expect(new GetPendingPasskeyRequestController({}, "request-id").exec(pendingRequestId)).rejects.toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });
});
