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

/*
 * Turn the JSON options a relying party library generates (bytes in base64url) into the options the passkey bridge
 * relays (bytes as `{ $bytes }`).
 */
export const toBridgeBytes = (base64url) => ({ $bytes: base64url });
export const toBridgeDescriptors = (descriptors) =>
  descriptors?.map((descriptor) => ({ ...descriptor, id: toBridgeBytes(descriptor.id) }));
const toBridgePrfValues = ({ first, second }) => ({
  first: toBridgeBytes(first),
  ...(second && { second: toBridgeBytes(second) }),
});
export const toBridgeExtensions = (extensions) => {
  const prf = extensions?.prf;
  if (!prf) {
    return extensions;
  }
  const evalByCredential =
    prf.evalByCredential &&
    Object.fromEntries(Object.entries(prf.evalByCredential).map(([id, values]) => [id, toBridgePrfValues(values)]));
  return {
    ...extensions,
    prf: {
      ...(prf.eval && { eval: toBridgePrfValues(prf.eval) }),
      ...(evalByCredential && { evalByCredential }),
    },
  };
};
