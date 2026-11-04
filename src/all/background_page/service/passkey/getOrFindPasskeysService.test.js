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
import { ApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions";
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import {
  defaultResourceDto,
  resourcePasskeyDto,
} from "passbolt-styleguide/src/shared/models/entity/resource/resourceEntity.test.data";
import { defaultResourceMetadataDto } from "passbolt-styleguide/src/shared/models/entity/resource/metadata/resourceMetadataEntity.test.data";
import { TEST_RESOURCE_TYPE_V5_PASSKEY } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeEntity.test.data";
import { metadata } from "passbolt-styleguide/test/fixture/encryptedMetadata/metadata";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import ResourcesCollection from "../../model/entity/resource/resourcesCollection";
import GetOrFindResourcesService from "../resource/getOrFindResourcesService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import GetOrFindPasskeysService from "./getOrFindPasskeysService";

describe("GetOrFindPasskeysService", () => {
  const account = new AccountEntity(defaultAccountDto());
  const apiClientOptions = new ApiClientOptions().setBaseUrl("https://localhost");

  /**
   * A passkey resource with the given metadata.
   * @param {object} metadataData Metadata fields to override.
   * @returns {object}
   */
  const passkeyDto = (metadataData = {}) =>
    resourcePasskeyDto({
      metadata: defaultResourceMetadataDto({
        resource_type_id: TEST_RESOURCE_TYPE_V5_PASSKEY,
        name: "Example passkey",
        username: "ada@example.com",
        uris: ["https://example.com"],
        credential_id: "yuDS1TCepE-VXzAgRc2VJw",
        ...metadataData,
      }),
    });

  /**
   * Make the user see the given resources.
   * @param {Array<object>} resourcesDto The resources.
   */
  const mockResources = (resourcesDto) => {
    jest
      .spyOn(GetOrFindResourcesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourcesCollection(resourcesDto));
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest
      .spyOn(GetOrFindResourceTypesService.prototype, "getOrFindAll")
      .mockResolvedValue(new ResourceTypesCollection(resourceTypesCollectionDto()));
  });

  describe("::getOrFindByRpId", () => {
    it("should find the passkeys of the rp id", async () => {
      expect.assertions(2);
      const passkey = passkeyDto();
      mockResources([passkey, passkeyDto({ uris: ["https://other.example.com"] })]);
      const passkeys = await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId("example.com");
      expect(passkeys).toHaveLength(1);
      expect(passkeys.items[0].id).toStrictEqual(passkey.id);
    });

    it("should keep only the passkeys whose credential id the site lists", async () => {
      expect.assertions(2);
      const listed = passkeyDto({ credential_id: "AAECAwQFBgcICQoLDA0ODw" });
      mockResources([listed, passkeyDto()]);
      const credentialIds = [Uint8Array.from({ length: 16 }, (_, index) => index), new Uint8Array([255])];
      const passkeys = await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId(
        "example.com",
        credentialIds,
      );
      expect(passkeys).toHaveLength(1);
      expect(passkeys.items[0].id).toStrictEqual(listed.id);
    });

    it("should find no passkey when the site lists none of the user's", async () => {
      expect.assertions(1);
      mockResources([passkeyDto()]);
      const passkeys = await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId("example.com", [
        new Uint8Array([1, 2, 3]),
      ]);
      expect(passkeys).toHaveLength(0);
    });

    it("should decrypt the metadata with the given passphrase when the resources are not cached", async () => {
      expect.assertions(1);
      mockResources([]);
      await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId("example.com", [], "passphrase");
      expect(GetOrFindResourcesService.prototype.getOrFindAll).toHaveBeenCalledWith("passphrase");
    });

    it.each([
      ["a website with a path", passkeyDto({ uris: ["https://example.com/login"] })],
      ["a website of a parent domain", passkeyDto({ uris: ["https://com"] })],
      ["no credential id", passkeyDto({ credential_id: undefined })],
      ["encrypted metadata", resourcePasskeyDto({ metadata: metadata.withAdaKey.encryptedMetadata[0] })],
      [
        "another resource type",
        defaultResourceDto({ metadata: defaultResourceMetadataDto({ uris: ["https://example.com"] }) }),
      ],
    ])("should not find a resource with %s", async (_, resourceDto) => {
      expect.assertions(1);
      mockResources([resourceDto]);
      const passkeys = await new GetOrFindPasskeysService(account, apiClientOptions).getOrFindByRpId("example.com");
      expect(passkeys).toHaveLength(0);
    });
  });
});
