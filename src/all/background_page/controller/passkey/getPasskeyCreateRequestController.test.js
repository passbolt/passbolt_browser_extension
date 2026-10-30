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
import PendingPasskeyCreateService from "../../service/passkey/pendingPasskeyCreateService";
import GetPasskeyCreateRequestController from "./getPasskeyCreateRequestController";

describe("GetPasskeyCreateRequestController", () => {
  const pendingRequestId = "d57c10f5-639d-5160-9c81-8a0c6c4ec856";

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  describe("::exec", () => {
    it("should give the verified rp id and the names the site wrote", async () => {
      expect.assertions(2);
      const options = new PasskeyCredentialCreationOptionsEntity(defaultPasskeyCredentialCreationOptionsDto());
      jest
        .spyOn(PendingPasskeyCreateService, "get")
        .mockReturnValue({ options, rpId: "example.com", clientDataJson: new Uint8Array() });
      const result = await new GetPasskeyCreateRequestController({}, "request-id").exec(pendingRequestId);
      expect(PendingPasskeyCreateService.get).toHaveBeenCalledWith(pendingRequestId);
      expect(result).toStrictEqual({
        rp_id: "example.com",
        name: "Example",
        user_name: "ada@example.com",
        user_display_name: "Ada Lovelace",
      });
    });

    it("should truncate the names the site wrote", async () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "a".repeat(300) } }),
      );
      jest
        .spyOn(PendingPasskeyCreateService, "get")
        .mockReturnValue({ options, rpId: "example.com", clientDataJson: new Uint8Array() });
      const result = await new GetPasskeyCreateRequestController({}, "request-id").exec(pendingRequestId);
      expect(result.name).toHaveLength(255);
    });

    it("should give the name the passkey will be saved with when the site gives none", async () => {
      expect.assertions(1);
      const options = new PasskeyCredentialCreationOptionsEntity(
        defaultPasskeyCredentialCreationOptionsDto({ rp: { id: "example.com", name: "" } }),
      );
      jest
        .spyOn(PendingPasskeyCreateService, "get")
        .mockReturnValue({ options, rpId: "example.com", clientDataJson: new Uint8Array() });
      const result = await new GetPasskeyCreateRequestController({}, "request-id").exec(pendingRequestId);
      expect(result.name).toStrictEqual("example.com");
    });

    it("should refuse when no request waits under the id", async () => {
      expect.assertions(1);
      await expect(new GetPasskeyCreateRequestController({}, "request-id").exec(pendingRequestId)).rejects.toThrow(
        "The passkey request is no longer pending.",
      );
    });
  });
});
