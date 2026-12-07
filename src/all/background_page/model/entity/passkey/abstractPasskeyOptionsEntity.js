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
import EntityV2 from "passbolt-styleguide/src/shared/models/entity/abstract/entityV2";
import EntitySchema from "passbolt-styleguide/src/shared/models/entity/abstract/entitySchema";
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import { PASSKEY_BASE64URL_REGEXP } from "passbolt-styleguide/src/shared/constants/passkey.const";
import Base64UrlConvert from "../../../../common/format/base64UrlConvert";

const USER_VERIFICATION_REQUIREMENTS = ["required", "preferred", "discouraged"];
const DEFAULT_USER_VERIFICATION = "preferred";
/** The only PublicKeyCredentialType. */
export const PUBLIC_KEY_CREDENTIAL_TYPE = "public-key";

/** Bytes as the passkey bridge relays them: base64url without padding, of a length that encodes whole bytes. */
export const PASSKEY_BYTES_SCHEMA = {
  type: "object",
  required: ["$bytes"],
  properties: {
    $bytes: { type: "string", pattern: PASSKEY_BASE64URL_REGEXP },
  },
};

/** PublicKeyCredentialDescriptor */
export const PASSKEY_CREDENTIAL_DESCRIPTOR_SCHEMA = {
  type: "object",
  required: ["type", "id"],
  properties: {
    type: { type: "string" },
    id: PASSKEY_BYTES_SCHEMA,
  },
};

/** AuthenticationExtensionsPRFValues */
const PASSKEY_PRF_VALUES_SCHEMA = {
  type: "object",
  required: ["first"],
  properties: {
    first: PASSKEY_BYTES_SCHEMA,
    second: PASSKEY_BYTES_SCHEMA,
  },
};

/** AuthenticationExtensionsPRFInputs. The keys of evalByCredential are credential ids: checked by the build rules. */
const PASSKEY_PRF_INPUTS_SCHEMA = {
  type: "object",
  required: [],
  properties: {
    eval: PASSKEY_PRF_VALUES_SCHEMA,
    evalByCredential: { type: "object" },
  },
};

/** AuthenticationExtensionsLargeBlobInputs. Which members are valid depends on the ceremony: checked by WebauthnClientService. */
const PASSKEY_LARGE_BLOB_INPUTS_SCHEMA = {
  type: "object",
  required: [],
  properties: {
    support: { type: "string" },
    read: { type: "boolean" },
    write: PASSKEY_BYTES_SCHEMA,
  },
};

/**
 * The public key options of a passkey request, written by the page. The schema is nested and validated down to the
 * leaves; unknown properties are dropped at every level, as WebAuthn ignores unknown members and extensions. Enumerated
 * WebAuthn strings are not enums in the schema: WebAuthn ignores unknown values, the getters apply the defaults.
 */
class AbstractPasskeyOptionsEntity extends EntityV2 {
  /**
   * Get the schema of the properties both ceremonies share.
   * @returns {object} schema
   */
  static getSchema() {
    return {
      type: "object",
      required: [],
      properties: {
        challenge: PASSKEY_BYTES_SCHEMA,
        extensions: {
          type: "object",
          required: [],
          properties: {
            prf: PASSKEY_PRF_INPUTS_SCHEMA,
            largeBlob: PASSKEY_LARGE_BLOB_INPUTS_SCHEMA,
          },
        },
      },
    };
  }

  /**
   * @inheritDoc
   * Validates the nested objects and arrays too, which EntitySchema leaves unchecked.
   */
  validateSchema(options) {
    super.validateSchema(options);
    this._props = AbstractPasskeyOptionsEntity.validateNestedSchema(this._props, this.cachedSchema);
  }

  /**
   * @inheritDoc
   * @throws {EntityValidationError} If evalByCredential of the prf extension is not a record of prf values.
   */
  validateBuildRules() {
    const evalByCredential = this._props.extensions?.prf?.evalByCredential;
    if (evalByCredential === undefined) {
      return;
    }
    const recordSchema = {
      type: "object",
      required: [],
      properties: Object.fromEntries(Object.keys(evalByCredential).map((key) => [key, PASSKEY_PRF_VALUES_SCHEMA])),
    };
    try {
      this._props.extensions.prf.evalByCredential = AbstractPasskeyOptionsEntity.validateNestedProp(
        "evalByCredential",
        evalByCredential,
        recordSchema,
      );
    } catch (error) {
      throw AbstractPasskeyOptionsEntity.nestError("extensions", AbstractPasskeyOptionsEntity.nestError("prf", error));
    }
  }

  /**
   * Validate the properties of an object, or the items of an array, against their schema, descending into the nested
   * objects and arrays, and drop the unknown properties.
   * @param {*} value The value, already checked against its type.
   * @param {object} schema The schema of the value.
   * @returns {*} The value without its unknown properties.
   * @throws {EntityValidationError} If a nested value does not validate, details nested by property.
   * @private
   */
  static validateNestedSchema(value, schema) {
    if (schema.type === "array" && schema.items) {
      return value.map((item, index) =>
        AbstractPasskeyOptionsEntity.validateNestedProp(String(index), item, schema.items),
      );
    }
    if (schema.type !== "object" || !schema.properties) {
      return value;
    }
    const result = EntitySchema.validateObject("", value, schema);
    for (const propName of Object.keys(result)) {
      result[propName] = AbstractPasskeyOptionsEntity.validateNestedProp(
        propName,
        result[propName],
        schema.properties[propName],
      );
    }
    return result;
  }

  /**
   * Validate a nested property against its schema.
   * @param {string} propName The name of the property, or the index of the item.
   * @param {*} value The value.
   * @param {object} schema The schema of the value.
   * @returns {*} The value without its unknown properties.
   * @throws {EntityValidationError} If the value does not validate, details nested under the property name.
   * @private
   */
  static validateNestedProp(propName, value, schema) {
    // The type check of EntitySchema accepts null and arrays as objects.
    if (schema.type === "object" && !AbstractPasskeyOptionsEntity.isObjectNotArray(value)) {
      const error = new EntityValidationError();
      error.addError(propName, "type", `The ${propName} should be an object.`);
      throw error;
    }
    try {
      return AbstractPasskeyOptionsEntity.validateNestedSchema(value, schema);
    } catch (error) {
      throw AbstractPasskeyOptionsEntity.nestError(propName, error);
    }
  }

  /**
   * Nest the details of a validation error under a property name.
   * @param {string} propName The property name.
   * @param {EntityValidationError} error The error.
   * @returns {EntityValidationError}
   */
  static nestError(propName, error) {
    const nestedError = new EntityValidationError();
    nestedError.details[propName] = error.details;
    return nestedError;
  }

  /**
   * Whether the value is an object that is neither null nor an array.
   * @param {*} value The value.
   * @returns {boolean}
   * @private
   */
  static isObjectNotArray(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * Decode bytes as the passkey bridge relays them.
   * @param {{$bytes: string}} bytes The validated bytes.
   * @returns {Uint8Array}
   */
  static decodeBytes(bytes) {
    return Base64UrlConvert.fromBase64Url(bytes.$bytes);
  }

  /**
   * Get the ids of the public key credentials of a descriptor list, ignoring the descriptors of other types.
   * @param {Array<object>} [descriptors] The validated PublicKeyCredentialDescriptor list.
   * @returns {Array<Uint8Array>}
   */
  static getCredentialIds(descriptors = []) {
    return descriptors
      .filter((descriptor) => descriptor.type === PUBLIC_KEY_CREDENTIAL_TYPE)
      .map((descriptor) => AbstractPasskeyOptionsEntity.decodeBytes(descriptor.id));
  }

  /**
   * Get a user verification requirement, "preferred" when absent or unknown.
   * @param {string} [userVerification] The requirement the page asked for.
   * @returns {string} "required", "preferred" or "discouraged".
   */
  static getUserVerification(userVerification) {
    return USER_VERIFICATION_REQUIREMENTS.includes(userVerification) ? userVerification : DEFAULT_USER_VERIFICATION;
  }

  /**
   * Get the challenge.
   * @returns {Uint8Array}
   */
  get challenge() {
    return AbstractPasskeyOptionsEntity.decodeBytes(this._props.challenge);
  }

  /**
   * Get the inputs of the prf extension, if the page asked for it. Bytes stay as the bridge relays them.
   * @returns {object|undefined}
   */
  get prf() {
    return this._props.extensions?.prf;
  }

  /**
   * Get the inputs of the largeBlob extension, if the page asked for it.
   * @returns {object|undefined}
   */
  get largeBlob() {
    return this._props.extensions?.largeBlob;
  }
}

export default AbstractPasskeyOptionsEntity;
