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
import AbstractPasskeyOptionsEntity, { PASSKEY_CREDENTIAL_DESCRIPTOR_SCHEMA } from "./abstractPasskeyOptionsEntity";

/**
 * PublicKeyCredentialRequestOptions of a navigator.credentials.get() call, bytes as the passkey bridge relays them.
 * Written by the page: WebauthnClientService checks it against the origin.
 */
class PasskeyCredentialRequestOptionsEntity extends AbstractPasskeyOptionsEntity {
  /**
   * Get the entity schema
   * @returns {object} schema
   */
  static getSchema() {
    return {
      type: "object",
      required: ["challenge"],
      properties: {
        ...AbstractPasskeyOptionsEntity.getSchema().properties,
        rpId: { type: "string" },
        allowCredentials: { type: "array", items: PASSKEY_CREDENTIAL_DESCRIPTOR_SCHEMA },
        userVerification: { type: "string" },
      },
    };
  }

  /**
   * @inheritDoc
   * @throws {EntityValidationError} If allowCredentials lists only credentials of unknown types (WebAuthn 5.8.3).
   */
  validateBuildRules() {
    super.validateBuildRules();
    const allowCredentials = this._props.allowCredentials ?? [];
    if (allowCredentials.length > 0 && this.allowCredentialIds.length === 0) {
      const error = new EntityValidationError();
      error.addError("allowCredentials", "type", "The allowCredentials should list a public key credential.");
      throw error;
    }
  }

  /**
   * Get the relying party id the page asked for, if any.
   * @returns {string|undefined}
   */
  get rpId() {
    return this._props.rpId;
  }

  /**
   * Get the ids of the credentials the page accepts. Empty: any discoverable credential of the relying party.
   * @returns {Array<Uint8Array>}
   */
  get allowCredentialIds() {
    return AbstractPasskeyOptionsEntity.getCredentialIds(this._props.allowCredentials);
  }

  /**
   * Get the user verification requirement.
   * @returns {string} "required", "preferred" or "discouraged".
   */
  get userVerification() {
    return AbstractPasskeyOptionsEntity.getUserVerification(this._props.userVerification);
  }
}

export default PasskeyCredentialRequestOptionsEntity;
