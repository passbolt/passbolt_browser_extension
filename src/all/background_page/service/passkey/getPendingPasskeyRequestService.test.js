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
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import { resourcePasskeyDto } from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import PendingPasskeyRequestService from "./pendingPasskeyRequestService";
import GetPendingPasskeyRequestService from "./getPendingPasskeyRequestService";

describe("GetPendingPasskeyRequestService", () => {
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  describe("::get", () => {
    it("should give the verified rp id and the names the site wrote", () => {
      expect.assertions(2);
      const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto());
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = new GetPendingPasskeyRequestService().get(pendingRequestId);
      expect(PendingPasskeyRequestService.get).toHaveBeenCalledWith(pendingRequestId);
      expect(result).toStrictEqual({
        rp_id: "example.com",
        name: "Example",
        user_name: "ada@example.com",
        user_display_name: "Ada Lovelace",
      });
    });

    it("should truncate the names the site wrote", () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "a".repeat(300) } }),
      );
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = new GetPendingPasskeyRequestService().get(pendingRequestId);
      expect(result.name).toHaveLength(255);
    });

    it("should give the name the passkey will be saved with when the site gives none", () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "" } }),
      );
      jest
        .spyOn(PendingPasskeyRequestService, "get")
        .mockReturnValue({ requestType: "create", preparedRequest: { options, rpId: "example.com" } });
      const result = new GetPendingPasskeyRequestService().get(pendingRequestId);
      expect(result.name).toStrictEqual("example.com");
    });

    it("should give the verified rp id and the name and username of the passkeys the user can pick", () => {
      expect.assertions(1);
      const passkey = resourcePasskeyDto();
      const options = new PasskeyCredentialRequestOptionsEntity(defaultPasskeyCredentialRequestOptionsDto());
      jest.spyOn(PendingPasskeyRequestService, "get").mockReturnValue({
        requestType: "get",
        preparedRequest: { options, rpId: "example.com" },
        passkeys: new ResourcesCollection([passkey]),
      });
      const result = new GetPendingPasskeyRequestService().get(pendingRequestId);
      expect(result).toStrictEqual({
        rp_id: "example.com",
        passkeys: [{ id: passkey.id, name: passkey.metadata.name, username: passkey.metadata.username }],
      });
    });

    it("should refuse when no request waits under the id", () => {
      expect.assertions(1);
      expect(() => new GetPendingPasskeyRequestService().get(pendingRequestId)).toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });

  describe("::getHeldChoicesForField", () => {
    it("should give the request held for the field and its passkeys, as the user picks from them", () => {
      expect.assertions(2);
      const passkey = resourcePasskeyDto();
      jest.spyOn(PendingPasskeyRequestService, "findHeldForField").mockReturnValue({
        requestId: pendingRequestId,
        pendingRequest: { passkeys: new ResourcesCollection([passkey]) },
      });
      const choices = new GetPendingPasskeyRequestService().getHeldChoicesForField(42, "password", true);
      expect(PendingPasskeyRequestService.findHeldForField).toHaveBeenCalledWith(42, "password", true);
      expect(choices).toStrictEqual({
        requestId: pendingRequestId,
        passkeys: [{ id: passkey.id, name: passkey.metadata.name, username: passkey.metadata.username }],
      });
    });

    it("should give no request and no passkey when none is held for the field", () => {
      expect.assertions(1);
      jest.spyOn(PendingPasskeyRequestService, "findHeldForField").mockReturnValue(null);
      expect(new GetPendingPasskeyRequestService().getHeldChoicesForField(42, "password")).toStrictEqual({
        requestId: null,
        passkeys: [],
      });
    });
  });
});
