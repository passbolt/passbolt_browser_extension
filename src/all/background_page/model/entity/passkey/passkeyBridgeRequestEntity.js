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
import EntityValidationError from "passbolt-styleguide/src/shared/models/entity/abstract/entityValidationError";
import {
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_REQUEST_TYPES,
  PASSKEY_SERVED_MEDIATIONS,
} from "../../../../common/passkey/passkeyBridgeProtocol";

/** The mediations passbolt serves for one call or the other; the build rules check the call. */
const SERVED_MEDIATIONS = [...new Set(Object.values(PASSKEY_SERVED_MEDIATIONS).flat())].filter(
  (mediation) => mediation !== undefined,
);

/**
 * The passkey request message the bridge sends to the background. It is written by the page: every field is a claim.
 */
class PasskeyBridgeRequestEntity extends EntityV2 {
  /**
   * Get the passkey bridge request entity schema
   * @returns {object} schema
   */
  static getSchema() {
    return {
      type: "object",
      required: ["type", "version", "requestType", "publicKey"],
      properties: {
        type: { type: "string", enum: [PASSKEY_REQUEST_TYPE] },
        version: { type: "integer", enum: [PASSKEY_PROTOCOL_VERSION] },
        requestType: { type: "string", enum: PASSKEY_REQUEST_TYPES },
        mediation: { type: "string", enum: SERVED_MEDIATIONS },
        publicKey: { type: "object" },
      },
    };
  }

  /**
   * @inheritDoc
   * The schema accepts null and arrays as objects: the public key options must be a plain object. The mediation must be
   * one passbolt serves for the call: the patch's filter can be skipped by anything in the page.
   */
  validateBuildRules() {
    const { requestType, mediation, publicKey } = this._props;
    if (publicKey === null || Array.isArray(publicKey)) {
      const error = new EntityValidationError();
      error.addError("publicKey", "type", "The publicKey should be an object.");
      throw error;
    }

    if (!PASSKEY_SERVED_MEDIATIONS[requestType].includes(mediation)) {
      const error = new EntityValidationError();
      error.addError("mediation", "enum", `The mediation is not served for a ${requestType} request.`);
      throw error;
    }
  }

  /**
   * Get the WebAuthn call the page made.
   * @returns {string} "create" or "get"
   */
  get requestType() {
    return this._props.requestType;
  }

  /**
   * Get the mediation the page asked for, if any.
   * @returns {string|undefined}
   */
  get mediation() {
    return this._props.mediation;
  }

  /**
   * Get the publicKey options of the page, not validated yet.
   * @returns {object}
   */
  get publicKey() {
    return this._props.publicKey;
  }
}

export default PasskeyBridgeRequestEntity;
