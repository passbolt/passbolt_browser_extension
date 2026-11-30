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
import ResourceTypesCollection from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection";
import { resourceTypesCollectionDto } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypesCollection.test.data";
import { RESOURCE_TYPE_V5_PASSKEY_SLUG } from "passbolt-styleguide/src/shared/models/entity/resourceType/resourceTypeSchemasDefinition";
import UserActiveSessionEntity, {
  USER_ACTIVE_SESSION_OFFLINE,
} from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity";
import { defaultUserActiveSessionDto } from "passbolt-styleguide/src/shared/models/entity/session/userActiveSessionEntity.test.data";
import PreparePasskeyRequestService from "./preparePasskeyRequestService";
import PasskeyStepAsideError from "../../error/passkeyStepAsideError";
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import PasskeyBridgeRequestEntity from "../../model/entity/passkey/passkeyBridgeRequestEntity";
import PasskeyCredentialCreationOptionsEntity from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity";
import { defaultPasskeyCredentialCreationOptionsDto } from "../../model/entity/passkey/passkeyCredentialCreationOptionsEntity.test.data";
import PasskeyCredentialRequestOptionsEntity from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity";
import { defaultPasskeyCredentialRequestOptionsDto } from "../../model/entity/passkey/passkeyCredentialRequestOptionsEntity.test.data";
import BuildApiClientOptionsService from "../account/buildApiClientOptionsService";
import GetOrFindActiveSessionService from "../activeSession/getOrFindActiveSessionService";
import GetOrFindResourceTypesService from "../resourceType/getOrFindResourceTypesService";
import GetOrFindSiteSettingsService from "../siteSettings/getOrFindSiteSettingsService";
import SiteSettingsEntity from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity";
import {
  passkeyInterceptionDisabledSiteSettings,
  passkeyInterceptionEnabledSiteSettings,
  passkeyResourceTypesAbsentSiteSettings,
  passkeyResourceTypesDisabledSiteSettings,
} from "passbolt-styleguide/src/shared/models/entity/siteSettings/siteSettingsEntity.test.data";
import { defaultPasskeyRequestDto } from "../../../common/passkey/passkeyBridgeProtocol.test.data";

describe("PreparePasskeyRequestService", () => {
  const origin = "https://example.com";

  /**
   * A get request of the page, as the controller validated it.
   * @param {object} publicKey Fields of the options to override.
   * @returns {PasskeyBridgeRequestEntity}
   */
  const getRequest = (publicKey = {}) =>
    new PasskeyBridgeRequestEntity(
      defaultPasskeyRequestDto({
        requestType: "get",
        mediation: "optional",
        publicKey: defaultPasskeyCredentialRequestOptionsDto(publicKey),
      }),
    );

  /**
   * A create request of the page, as the controller validated it.
   * @returns {PasskeyBridgeRequestEntity}
   */
  const createRequest = () =>
    new PasskeyBridgeRequestEntity(
      defaultPasskeyRequestDto({
        requestType: "create",
        mediation: undefined,
        publicKey: defaultPasskeyCredentialCreationOptionsDto(),
      }),
    );

  /**
   * The policy for an account of the given instance.
   * @param {string} domain The url of the passbolt instance.
   * @returns {PreparePasskeyRequestService}
   */
  const policyOf = (domain = "https://passbolt.local") => {
    const account = new AccountEntity(defaultAccountDto({ domain: domain }));
    return new PreparePasskeyRequestService(account, BuildApiClientOptionsService.buildFromAccount(account));
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest
      .spyOn(GetOrFindSiteSettingsService.prototype, "getOrFind")
      .mockResolvedValue(new SiteSettingsEntity(passkeyInterceptionEnabledSiteSettings()));
    jest
      .spyOn(GetOrFindActiveSessionService.prototype, "getOrFind")
      .mockImplementation(async () => new UserActiveSessionEntity(defaultUserActiveSessionDto()));
    jest
      .spyOn(GetOrFindResourceTypesService.prototype, "getOrFindAll")
      .mockImplementation(async () => new ResourceTypesCollection(resourceTypesCollectionDto()));
  });

  describe("PreparePasskeyRequestService::prepare", () => {
    it("should prepare a get request passbolt may serve", async () => {
      expect.assertions(3);
      const preparedRequest = await policyOf().prepare(origin, getRequest());
      expect(preparedRequest.options).toBeInstanceOf(PasskeyCredentialRequestOptionsEntity);
      expect(preparedRequest.rpId).toBe("example.com");
      expect(JSON.parse(new TextDecoder().decode(preparedRequest.clientDataJson))).toMatchObject({
        type: "webauthn.get",
        origin: origin,
      });
    });

    it("should prepare a create request passbolt may serve", async () => {
      expect.assertions(4);
      const preparedRequest = await policyOf().prepare(origin, createRequest());
      expect(preparedRequest.options).toBeInstanceOf(PasskeyCredentialCreationOptionsEntity);
      expect(preparedRequest.rpId).toBe("example.com");
      expect(preparedRequest.origin).toBe(origin);
      expect(JSON.parse(new TextDecoder().decode(preparedRequest.clientDataJson))).toMatchObject({
        type: "webauthn.create",
        origin: origin,
      });
    });

    it("should serve a subdomain of the passbolt instance host", async () => {
      expect.assertions(1);
      const preparedRequest = await policyOf("https://example.com").prepare(
        "https://app.example.com",
        getRequest({ rpId: "app.example.com" }),
      );
      expect(preparedRequest.rpId).toBe("app.example.com");
    });

    it.each([
      ["comes from the passbolt instance", "https://passbolt.local", "https://passbolt.local"],
      ["comes from the origin of a passbolt instance under a path", "https://example.com/tenant-a", origin],
      ["claims the passbolt instance host from a subdomain", "https://example.com", "https://app.example.com"],
    ])("should step aside before any network call when the request %s", async (_, domain, requestOrigin) => {
      expect.assertions(2);
      await expect(policyOf(domain).prepare(requestOrigin, getRequest())).rejects.toThrow(PasskeyStepAsideError);
      expect(GetOrFindActiveSessionService.prototype.getOrFind).not.toHaveBeenCalled();
    });

    it("should refuse options that are not valid", async () => {
      expect.assertions(2);
      await expect(policyOf().prepare(origin, getRequest({ challenge: undefined }))).rejects.toThrow(
        EntityValidationError,
      );
      expect(GetOrFindActiveSessionService.prototype.getOrFind).not.toHaveBeenCalled();
    });

    it("should step aside on a relying party the origin may not claim", async () => {
      expect.assertions(1);
      await expect(policyOf().prepare(origin, getRequest({ rpId: "bank.com" }))).rejects.toThrow(PasskeyStepAsideError);
    });

    it("should step aside on a conditional get with a prf evalByCredential input", async () => {
      expect.assertions(1);
      const request = new PasskeyBridgeRequestEntity(
        defaultPasskeyRequestDto({
          requestType: "get",
          mediation: "conditional",
          publicKey: defaultPasskeyCredentialRequestOptionsDto({
            extensions: { prf: { evalByCredential: { AAECAwQFBgcICQoLDA0ODw: { first: { $bytes: "AQ" } } } } },
          }),
        }),
      );
      await expect(policyOf().prepare(origin, request)).rejects.toThrow(PasskeyStepAsideError);
    });

    it.each([
      ["signed out", { is_authenticated: false }],
      ["waiting for multi-factor authentication", { is_mfa_required: true }],
      ["signed in offline", { type: USER_ACTIVE_SESSION_OFFLINE }],
    ])("should step aside when the user is %s", async (_, session) => {
      expect.assertions(2);
      GetOrFindActiveSessionService.prototype.getOrFind.mockImplementation(
        async () => new UserActiveSessionEntity(defaultUserActiveSessionDto(session)),
      );
      await expect(policyOf().prepare(origin, getRequest())).rejects.toThrow(PasskeyStepAsideError);
      expect(GetOrFindResourceTypesService.prototype.getOrFindAll).not.toHaveBeenCalled();
    });

    it.each([
      [
        "the organisation disabled the passkey resource types",
        () => new SiteSettingsEntity(passkeyResourceTypesDisabledSiteSettings()),
      ],
      [
        "the server does not send the passkey resource types flag",
        () => new SiteSettingsEntity(passkeyResourceTypesAbsentSiteSettings()),
      ],
      [
        "the organisation disabled the passkey interception",
        () => new SiteSettingsEntity(passkeyInterceptionDisabledSiteSettings()),
      ],
      ["the site settings are unavailable", () => null],
    ])("should step aside when %s", async (_, getSiteSettings) => {
      expect.assertions(2);
      GetOrFindSiteSettingsService.prototype.getOrFind.mockImplementation(async () => getSiteSettings());
      await expect(policyOf().prepare(origin, getRequest())).rejects.toThrow(PasskeyStepAsideError);
      expect(GetOrFindResourceTypesService.prototype.getOrFindAll).not.toHaveBeenCalled();
    });

    it.each([
      [
        "the passkey resource type is disabled",
        () =>
          new ResourceTypesCollection(
            resourceTypesCollectionDto().filter((resourceType) => resourceType.slug !== RESOURCE_TYPE_V5_PASSKEY_SLUG),
          ),
      ],
      ["the resource types are not cached offline", () => null],
    ])("should step aside when %s", async (_, getResourceTypes) => {
      expect.assertions(1);
      GetOrFindResourceTypesService.prototype.getOrFindAll.mockImplementation(async () => getResourceTypes());
      await expect(policyOf().prepare(origin, getRequest())).rejects.toThrow(PasskeyStepAsideError);
    });
  });
});
