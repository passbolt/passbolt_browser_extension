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
 * The words the passkey hook (page MAIN world), the passkey bridge (ISOLATED content script) and the background use
 * to talk to each other. Shared by all three so they cannot drift apart.
 */

/** The type of the window message the hook posts to the bridge. */
export const PASSKEY_REQUEST_TYPE = "passbolt.passkey.request";

/** The type of the message the hook posts on its port when the page aborts the request or the hook gives up. */
export const PASSKEY_CANCEL_TYPE = "cancel";

/** The version of the request format. */
export const PASSKEY_PROTOCOL_VERSION = 1;

/** The name of the runtime port the bridge opens to the background. */
export const PASSKEY_BRIDGE_PORT_NAME = "passbolt-passkey-bridge";

/**
 * The Symbol.for key of the guard the patch puts on CredentialsContainer.prototype, so it is installed only once. The
 * value keeps its first name: a patch of an earlier version, still running in an open tab after an update, must keep
 * stopping the new one from wrapping the calls a second time.
 */
export const PASSKEY_PATCH_GUARD_KEY = "passbolt.passkey.hook";

/** The Symbol.for key of the guard the bridge puts on its ISOLATED world global, so one live bridge runs per document. */
export const PASSKEY_BRIDGE_GUARD_KEY = "passbolt.passkey.bridge";

/** The WebAuthn calls the hook relays. */
export const PASSKEY_REQUEST_TYPES = ["create", "get"];

/** The mediations the page can ask for. */
export const PASSKEY_MEDIATIONS = ["silent", "optional", "conditional", "required"];

/** The largest request accepted, counted as characters of its JSON form, bytes as base64url. */
export const PASSKEY_MAX_REQUEST_SIZE = 128 * 1024;

/** What the bridge or the background tells the hook to do, in the result of its answer. */
export const PASSKEY_ACTION = {
  RECEIVED: "received",
  STEP_ASIDE: "step-aside",
  REPLACED: "replaced",
  TAKEN: "taken",
  ANSWER: "answer",
};

/** The DOMException names passbolt's own errors carry, in the result of a `{success: false}` answer. */
export const PASSKEY_ERROR_NAME = {
  NOT_ALLOWED: "NotAllowedError",
  INVALID_STATE: "InvalidStateError",
};

/** The type of the message the bridge posts on its port while passbolt waits for the user, so the service worker stays alive. */
export const PASSKEY_KEEPALIVE_TYPE = "keepalive";

/** The bridge's acknowledgement: a live bridge has the request, the hook can wait for the final answer. */
export const PASSKEY_RECEIVED_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.RECEIVED }),
});

/**
 * What the background tells a bridge whose port another port of the same document replaced: a second bridge of the
 * page relays the request (Safari keeps the old bridges of open tabs alive after an extension re-enable). The bridge
 * ends its relay without answering the hook, never relayed to it.
 */
export const PASSKEY_REPLACED_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.REPLACED }),
});

/**
 * What the background tells the hook when passbolt shows the request to the user: from then on, the request ends with
 * passbolt's own error when the hook gives up waiting, no longer with the browser.
 */
export const PASSKEY_TAKEN_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.TAKEN }),
});

/** The answer that lets the browser handle the request itself. */
export const PASSKEY_STEP_ASIDE_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.STEP_ASIDE }),
});
