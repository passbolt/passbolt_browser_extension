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
import AbstractPasskeyOptionsEntity, {
  PASSKEY_BYTES_SCHEMA,
  PASSKEY_CREDENTIAL_DESCRIPTOR_SCHEMA,
} from "./abstractPasskeyOptionsEntity";
import TextTruncate from "../../../utils/format/textTruncate";

// WebAuthn 5.1.3 step 5: user.id is 1 to 64 bytes.
const USER_ID_MIN_BYTES = 1;
const USER_ID_MAX_BYTES = 64;
/**
 * The longest site name, user name and display name passbolt stores, in code points. WebAuthn lets the authenticator
 * truncate them (WebAuthn 6.4.1.1).
 */
const USER_TEXT_MAX_LENGTH = 255;

/**
 * PublicKeyCredentialCreationOptions of a navigator.credentials.create() call, bytes as the passkey bridge relays
 * them. Written by the page: WebauthnClientService checks it against the origin.
 */
class PasskeyCredentialCreationOptionsEntity extends AbstractPasskeyOptionsEntity {
  /**
   * Get the entity schema
   * @returns {object} schema
   */
  static getSchema() {
    const abstractPasskeyOptionsEntitySchema = AbstractPasskeyOptionsEntity.getSchema();
    const abstractExtensionsSchema = abstractPasskeyOptionsEntitySchema.properties.extensions;
    return {
      type: "object",
      required: ["rp", "user", "challenge", "pubKeyCredParams"],
      properties: {
        ...abstractPasskeyOptionsEntitySchema.properties,
        rp: {
          type: "object",
          required: ["name"],
          properties: {
            id: { type: "string" },
            name: { type: "string" },
          },
        },
        user: {
          type: "object",
          required: ["id", "name", "displayName"],
          properties: {
            id: PASSKEY_BYTES_SCHEMA,
            name: { type: "string" },
            displayName: { type: "string" },
          },
        },
        pubKeyCredParams: {
          type: "array",
          items: {
            type: "object",
            required: ["type", "alg"],
            properties: {
              type: { type: "string" },
              alg: { type: "integer" },
            },
          },
        },
        excludeCredentials: { type: "array", items: PASSKEY_CREDENTIAL_DESCRIPTOR_SCHEMA },
        authenticatorSelection: {
          type: "object",
          required: [],
          properties: {
            authenticatorAttachment: { type: "string" },
            userVerification: { type: "string" },
          },
        },
        extensions: {
          ...abstractExtensionsSchema,
          properties: {
            ...abstractExtensionsSchema.properties,
            credProps: { type: "boolean" },
          },
        },
      },
    };
  }

  /**
   * @inheritDoc
   * @throws {EntityValidationError} If the user id is not 1 to 64 bytes long.
   */
  validateBuildRules() {
    super.validateBuildRules();
    const userIdLength = this.userId.length;
    if (userIdLength < USER_ID_MIN_BYTES || userIdLength > USER_ID_MAX_BYTES) {
      const error = new EntityValidationError();
      error.addError("id", "length", `The user.id should be ${USER_ID_MIN_BYTES} to ${USER_ID_MAX_BYTES} bytes.`);
      throw AbstractPasskeyOptionsEntity.nestError("user", error);
    }
  }

  /**
   * Get the relying party id the page asked for, if any.
   * @returns {string|undefined}
   */
  get rpId() {
    return this._props.rp.id;
  }

  /**
   * Get the relying party name.
   * @returns {string}
   */
  get rpName() {
    return this._props.rp.name;
  }

  /**
   * Get the user handle.
   * @returns {Uint8Array}
   */
  get userId() {
    return AbstractPasskeyOptionsEntity.decodeBytes(this._props.user.id);
  }

  /**
   * Get the user name.
   * @returns {string}
   */
  get userName() {
    return this._props.user.name;
  }

  /**
   * Get the user display name.
   * @returns {string}
   */
  get userDisplayName() {
    return this._props.user.displayName;
  }

  /**
   * Get the public key credential parameters, in the order of preference of the page.
   * @returns {Array<{type: string, alg: number}>}
   */
  get pubKeyCredParams() {
    return this._props.pubKeyCredParams;
  }

  /**
   * Get the ids of the credentials the page does not want to register again.
   * @returns {Array<Uint8Array>}
   */
  get excludeCredentialIds() {
    return AbstractPasskeyOptionsEntity.getCredentialIds(this._props.excludeCredentials);
  }

  /**
   * Get the authenticator attachment the page asked for, if any.
   * @returns {string|undefined}
   */
  get authenticatorAttachment() {
    return this._props.authenticatorSelection?.authenticatorAttachment;
  }

  /**
   * Get the user verification requirement.
   * @returns {string} "required", "preferred" or "discouraged".
   */
  get userVerification() {
    return AbstractPasskeyOptionsEntity.getUserVerification(this._props.authenticatorSelection?.userVerification);
  }

  /**
   * Whether the page asked for the credProps extension.
   * @returns {boolean}
   */
  get isCredPropsRequested() {
    return this._props.extensions?.credProps === true;
  }

  /**
   * Get the names a new passkey is saved with: the default name (the site name, else the rp id), the user name and
   * the display name, truncated to what passbolt stores.
   * @param {string} rpId The rp id of the request.
   * @returns {{name: string, username: string, displayName: string}}
   */
  getNames(rpId) {
    return {
      name: TextTruncate.truncate(this.rpName, USER_TEXT_MAX_LENGTH) || rpId,
      username: TextTruncate.truncate(this.userName, USER_TEXT_MAX_LENGTH),
      displayName: TextTruncate.truncate(this.userDisplayName, USER_TEXT_MAX_LENGTH),
    };
  }
}

export default PasskeyCredentialCreationOptionsEntity;
