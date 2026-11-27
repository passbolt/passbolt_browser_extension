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
 * The words the passkey patch (page MAIN world), the passkey bridge (ISOLATED content script) and the background use
 * to talk to each other: the patch and the bridge on their channel, the bridge and the background on a runtime port.
 * Shared by all three so they cannot drift apart.
 */

/** The type of the request the bridge sends to the background. */
export const PASSKEY_REQUEST_TYPE = "passbolt.passkey.request";

/** The version of the passkey protocol: of the channel, stated by the patch when it adopts it, and of the requests. */
export const PASSKEY_PROTOCOL_VERSION = 1;

/** The name of the runtime port the bridge opens to the background. */
export const PASSKEY_BRIDGE_PORT_NAME = "passbolt-passkey-bridge";

/** The Symbol.for key of the guard the patch puts on CredentialsContainer.prototype, so it is installed only once. */
export const PASSKEY_PATCH_GUARD_KEY = "passbolt.passkey.hook";

/** The Symbol.for key of the guard the bridge puts on its ISOLATED world global, so one live bridge runs per document. */
export const PASSKEY_BRIDGE_GUARD_KEY = "passbolt.passkey.bridge";

/** The WebAuthn calls the patch relays. */
export const PASSKEY_REQUEST_TYPES = ["create", "get"];

/**
 * The mediations passbolt serves, per call. Silent needs no UI, conditional create and immediate get are not served:
 * they stay with the browser, and never take the place of a pending conditional get. The patch hands the others to
 * the browser, and the background refuses them, as anything in the page can send a request.
 */
export const PASSKEY_SERVED_MEDIATIONS = Object.freeze({
  create: Object.freeze([undefined, "optional", "required"]),
  get: Object.freeze([undefined, "optional", "required", "conditional"]),
});

/** The largest request accepted, counted as characters of its JSON form, bytes as base64url. */
export const PASSKEY_MAX_REQUEST_SIZE = 128 * 1024;

/** What the background tells the bridge, in the result of its answer. */
export const PASSKEY_ACTION = {
  STEP_ASIDE: "step-aside",
  REPLACED: "replaced",
  TAKEN: "taken",
  ANSWER: "answer",
};

/** The DOMException names passbolt's own errors carry, in the result of a `{success: false}` answer of the background. */
export const PASSKEY_ERROR_NAME = {
  NOT_ALLOWED: "NotAllowedError",
  INVALID_STATE: "InvalidStateError",
};

/** The type of the message the bridge posts on its port while passbolt waits for the user, so the service worker stays alive. */
export const PASSKEY_KEEPALIVE_TYPE = "keepalive";

/**
 * What the background tells a bridge whose port another port of the same document replaced: a second bridge of the
 * page relays the request (Safari keeps the old bridges of open tabs alive after an extension re-enable). The bridge
 * ends its relay without answering the patch, never relayed to it.
 */
export const PASSKEY_REPLACED_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.REPLACED }),
});

/**
 * What the background tells the bridge when passbolt shows the request to the user: from then on, the request ends
 * with passbolt's own error when the patch gives up waiting, no longer with the browser.
 */
export const PASSKEY_TAKEN_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.TAKEN }),
});

/** The background's answer that lets the browser handle the request itself. */
export const PASSKEY_STEP_ASIDE_ANSWER = Object.freeze({
  success: true,
  result: Object.freeze({ action: PASSKEY_ACTION.STEP_ASIDE }),
});

/**
 * The events of the channel between the patch and the bridge. The bridge hands the channel over in a channel-init
 * window event; every other event travels on the channel, in an envelope (see PasskeyChannelEnvelope).
 */
export const PASSKEY_CHANNEL_EVENT = Object.freeze({
  CHANNEL_INIT: "passbolt.webauthn.channel-init",
  CHANNEL_READY: "passbolt.webauthn.channel-ready",
  CREATE: "passbolt.webauthn.create",
  GET: "passbolt.webauthn.get",
  CANCEL: "passbolt.webauthn.cancel",
  RECEIVED: "passbolt.webauthn.received",
  TAKEN: "passbolt.webauthn.taken",
  ANSWER: "passbolt.webauthn.answer",
});

/** The names of the errors the bridge answers the patch with on the channel, besides passbolt's own DOMException names. */
export const PASSKEY_CHANNEL_ERROR_NAME = Object.freeze({
  STEP_ASIDE: "StepAside",
  CHANNEL_UNAVAILABLE: "ChannelUnavailable",
});

/** The answer on the channel that lets the browser handle the request itself. */
export const PASSKEY_CHANNEL_STEP_ASIDE_ANSWER = Object.freeze({
  success: false,
  error: Object.freeze({ name: PASSKEY_CHANNEL_ERROR_NAME.STEP_ASIDE }),
  data: null,
});

/**
 * The answer on the channel of a bridge left behind by a previous extension context: the patch lets the browser handle
 * this request and every later one.
 */
export const PASSKEY_CHANNEL_UNAVAILABLE_ANSWER = Object.freeze({
  success: false,
  error: Object.freeze({ name: PASSKEY_CHANNEL_ERROR_NAME.CHANNEL_UNAVAILABLE }),
  data: null,
});
