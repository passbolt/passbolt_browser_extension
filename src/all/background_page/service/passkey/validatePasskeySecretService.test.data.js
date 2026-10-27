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

/**
 * A decrypted passkey secret for example.com. Its key was generated for the data contract example and is used nowhere.
 * @param {object} data Fields to override.
 * @returns {object}
 */
export const defaultPasskeySecretDto = (data = {}) => ({
  object_type: "PASSBOLT_SECRET_DATA",
  rp_id: "example.com",
  credential_id: "yuDS1TCepE-VXzAgRc2VJw",
  user_handle: "tgxcV0RS0EwaVt_lsRJB63GS0tUJcLPeJz5o2rlkG8M",
  user_display_name: "Alice Martin",
  private_key:
    "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQguHI-5zZwXwevH0ygppdhTAlk2cjtLF2zE9iRjEyvGaChRANCAAS4os8mjfeCHpB4oL_F6b8lnsXVAiM1BhAm2ZszurCdU01PVaKuCZlUzgueiIk6bDLl60K03ykfhnHfcqiwSWsz",
  hmac_credentials: {
    algorithm: "hmac-sha256",
    cred_with_uv: "4Kq6Bm8-l_UqCF_YNagyT6J2HxKa5DAGjbBFJbdrlQE",
    cred_without_uv: "_xRz7NJyQFi8hVFLoITHvgl2qI_BJOk7YNNfTuhS6wE",
  },
  ...data,
});
