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
import { parse as parseUuid } from "uuid";
import Uint8ArrayConvert from "../format/uint8ArrayConvert";

/** The AAGUID of passbolt as a passkey provider, the same for every edition. */
export const PASSBOLT_AAGUID = "cfaab5f6-fc83-4d1c-a1da-007c1c9f2c27";

/** The bits of the flags byte (WebAuthn 6.1). */
export const AUTHENTICATOR_DATA_FLAGS = Object.freeze({
  USER_PRESENT: 0x01,
  USER_VERIFIED: 0x04,
  BACKUP_ELIGIBLE: 0x08,
  BACKED_UP: 0x10,
  ATTESTED_CREDENTIAL_DATA: 0x40,
});

/**
 * Builds the authenticator data passbolt signs and returns (WebAuthn 6.1). Passbolt passkeys are multi-device
 * credentials stored on the server, so backup eligible and backed up are always set, and they keep no signature
 * counter, which stays 0. Every passbolt ceremony asks the user to confirm, so user present is always set.
 */
class AuthenticatorDataBuilder {
  /**
   * Build the authenticator data.
   * @param {object} params
   * @param {string} params.rpId The relying party id.
   * @param {boolean} params.userVerified Whether the user was verified in this ceremony.
   * @param {object} [params.attestedCredential] The new credential, at registration only.
   * @param {Uint8Array} params.attestedCredential.credentialId The credential id.
   * @param {Uint8Array} params.attestedCredential.cosePublicKey The credential public key, as a COSE_Key.
   * @returns {Promise<Uint8Array>}
   */
  static async build({ rpId, userVerified, attestedCredential }) {
    const rpIdHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rpId)));
    let flags =
      AUTHENTICATOR_DATA_FLAGS.USER_PRESENT |
      AUTHENTICATOR_DATA_FLAGS.BACKUP_ELIGIBLE |
      AUTHENTICATOR_DATA_FLAGS.BACKED_UP;
    if (userVerified) {
      flags |= AUTHENTICATOR_DATA_FLAGS.USER_VERIFIED;
    }
    if (attestedCredential) {
      flags |= AUTHENTICATOR_DATA_FLAGS.ATTESTED_CREDENTIAL_DATA;
    }
    const signCount = new Uint8Array(4);
    const parts = [rpIdHash, Uint8Array.of(flags), signCount];
    if (attestedCredential) {
      parts.push(AuthenticatorDataBuilder.buildAttestedCredentialData(attestedCredential));
    }
    return Uint8ArrayConvert.concat(parts);
  }

  /**
   * Build the attested credential data: AAGUID, credential id length and credential id, credential public key
   * (WebAuthn 6.5.1).
   * @param {object} attestedCredential
   * @param {Uint8Array} attestedCredential.credentialId The credential id, at most 1023 bytes.
   * @param {Uint8Array} attestedCredential.cosePublicKey The credential public key, as a COSE_Key.
   * @returns {Uint8Array}
   * @private
   */
  static buildAttestedCredentialData({ credentialId, cosePublicKey }) {
    const aaguid = parseUuid(PASSBOLT_AAGUID);
    const credentialIdLength = Uint8Array.of(credentialId.length >> 8, credentialId.length & 0xff);
    return Uint8ArrayConvert.concat([aaguid, credentialIdLength, credentialId, cosePublicKey]);
  }
}

export default AuthenticatorDataBuilder;
