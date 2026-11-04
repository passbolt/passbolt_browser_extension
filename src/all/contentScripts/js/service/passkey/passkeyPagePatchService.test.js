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
import {
  PASSKEY_CANCEL_TYPE,
  PASSKEY_PROTOCOL_VERSION,
  PASSKEY_RECEIVED_ANSWER,
  PASSKEY_REQUEST_TYPE,
  PASSKEY_STEP_ASIDE_ANSWER,
  PASSKEY_TAKEN_ANSWER,
} from "../../../../common/passkey/passkeyBridgeProtocol";
import {
  defaultPasskeyCreateOptions,
  defaultPasskeyGetOptions,
  defaultAuthenticationResponseJson,
  defaultRegistrationResponseJson,
  defineWebauthnInterfaces,
  deleteWebauthnInterfaces,
} from "./passkeyPagePatchService.test.data";

describe("PasskeyPagePatchService", () => {
  let originalCreate, originalGet, bridgePorts;

  /**
   * Answer the last request the hook posted, as the bridge would.
   * @param {object} answer The answer to send.
   */
  const answerAsTheBridge = (answer) => bridgePorts[bridgePorts.length - 1].postMessage(answer);

  /**
   * The next message the hook posts on the last bridge port. It comes through a real MessageChannel, so Node builds
   * it in its own realm: compare it with toEqual, as toStrictEqual also compares its prototype.
   * @returns {Promise<object>}
   */
  const nextMessageFromTheHook = () =>
    new Promise((resolve) => {
      bridgePorts[bridgePorts.length - 1].onmessage = (event) => resolve(event.data);
    });

  /**
   * The options the hook handed to the browser.
   * @param {jest.Mock} original The browser's create or get mock.
   * @returns {object}
   */
  const theOptionsGivenToTheBrowser = (original) => original.mock.calls[0][0];

  /**
   * Let the messages already posted on the ports reach the hook. Node delivers them on the event loop, not on a timer.
   * @returns {Promise<void>}
   */
  const flushPortMessages = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    originalCreate = jest.fn().mockResolvedValue("created");
    originalGet = jest.fn().mockResolvedValue("got");
    global.CredentialsContainer = class CredentialsContainer {};
    CredentialsContainer.prototype.create = originalCreate;
    CredentialsContainer.prototype.get = originalGet;
    Object.defineProperty(navigator, "credentials", { value: new CredentialsContainer(), configurable: true });
    bridgePorts = [];
    window.location.origin = "https://localhost";
    window.origin = "https://localhost";
    window.isSecureContext = true;
    window.postMessage = jest.fn((message, targetOrigin, transfer) => bridgePorts.push(transfer[0]));
    jest.isolateModules(() => require("./passkeyPagePatchService").default.install());
  });

  afterEach(() => {
    for (const bridgePort of bridgePorts) {
      bridgePort.close();
    }
    delete window.postMessage;
    delete window.location.origin;
    delete window.origin;
    delete window.isSecureContext;
    delete global.CredentialsContainer;
    jest.useRealTimers();
  });

  it("should post the request to the bridge on its own window, with a port to answer on", () => {
    expect.assertions(4);
    const options = defaultPasskeyGetOptions({ mediation: "conditional" });
    navigator.credentials.get(options);
    navigator.credentials.create(defaultPasskeyCreateOptions());
    const [message, targetOrigin, transfer] = window.postMessage.mock.calls[0];
    expect(message).toStrictEqual({
      type: PASSKEY_REQUEST_TYPE,
      version: PASSKEY_PROTOCOL_VERSION,
      requestType: "get",
      mediation: "conditional",
      publicKey: options.publicKey,
    });
    expect(targetOrigin).toBe("https://localhost");
    expect(transfer).toHaveLength(1);
    expect(window.postMessage.mock.calls[1][0].requestType).toBe("create");
  });

  it.each([
    ["get", defaultPasskeyGetOptions, "got"],
    ["create", defaultPasskeyCreateOptions, "created"],
  ])(
    "should hand a %s back to the browser with the page's options when passbolt steps aside",
    async (type, build, result) => {
      expect.assertions(3);
      const options = build();
      const call = navigator.credentials[type](options);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(call).resolves.toBe(result);
      const original = type === "get" ? originalGet : originalCreate;
      expect(theOptionsGivenToTheBrowser(original)).toBe(options);
      expect(original.mock.contexts[0]).toBe(navigator.credentials);
    },
  );

  it("should not throw in a browser without CredentialsContainer", () => {
    expect.assertions(1);
    delete global.CredentialsContainer;
    expect(() => jest.isolateModules(() => require("./passkeyPagePatchService").default.install())).not.toThrow();
  });

  it("should not wrap the browser's calls again when it is injected a second time", async () => {
    expect.assertions(3);
    jest.isolateModules(() => require("./passkeyPagePatchService").default.install());
    const options = defaultPasskeyGetOptions();
    const call = navigator.credentials.get(options);
    answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
    await expect(call).resolves.toBe("got");
    jest.advanceTimersByTime(600000);
    expect(window.postMessage).toHaveBeenCalledTimes(1);
    expect(originalGet.mock.calls).toStrictEqual([[options]]);
  });

  it("should pass the browser's rejection through to the page", async () => {
    expect.assertions(1);
    const error = new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
    originalGet.mockRejectedValue(error);
    const result = navigator.credentials.get(defaultPasskeyGetOptions());
    answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
    await expect(result).rejects.toBe(error);
  });

  it("should leave calls that are not about passkeys to the browser, without asking passbolt", async () => {
    expect.assertions(3);
    await navigator.credentials.get({ password: true });
    expect(window.postMessage).not.toHaveBeenCalled();
    expect(originalGet).toHaveBeenCalledWith({ password: true });
    expect(originalGet.mock.contexts[0]).toBe(navigator.credentials);
  });

  it.each([
    ["a silent get", "get", () => defaultPasskeyGetOptions({ mediation: "silent" })],
    ["an immediate get", "get", () => defaultPasskeyGetOptions({ mediation: "immediate" })],
    ["a conditional create", "create", () => defaultPasskeyCreateOptions({ mediation: "conditional" })],
    [
      "a get with a ui mode",
      "get",
      () => defaultPasskeyGetOptions({ publicKey: { ...defaultPasskeyGetOptions().publicKey, uiMode: "immediate" } }),
    ],
    ["a get that also asks for a password", "get", () => defaultPasskeyGetOptions({ password: true })],
    ["a get that also asks for an identity", "get", () => defaultPasskeyGetOptions({ identity: { providers: [] } })],
  ])("should leave %s to the browser, without asking passbolt", async (_, requestType, build) => {
    expect.assertions(2);
    const options = build();
    await navigator.credentials[requestType](options);
    expect(window.postMessage).not.toHaveBeenCalled();
    expect((requestType === "get" ? originalGet : originalCreate).mock.calls[0][0]).toBe(options);
  });

  it.each([
    ["a get without mediation", "get", () => defaultPasskeyGetOptions()],
    ["an optional get", "get", () => defaultPasskeyGetOptions({ mediation: "optional" })],
    ["a required get", "get", () => defaultPasskeyGetOptions({ mediation: "required" })],
    ["a conditional get", "get", () => defaultPasskeyGetOptions({ mediation: "conditional" })],
    ["a create without mediation", "create", () => defaultPasskeyCreateOptions()],
    ["an optional create", "create", () => defaultPasskeyCreateOptions({ mediation: "optional" })],
    ["a get with a signal", "get", () => defaultPasskeyGetOptions({ signal: new AbortController().signal })],
    ["a get with an undefined password member", "get", () => defaultPasskeyGetOptions({ password: undefined })],
  ])("should ask passbolt for %s", (_, requestType, build) => {
    expect.assertions(1);
    navigator.credentials[requestType](build());
    expect(window.postMessage).toHaveBeenCalledTimes(1);
  });

  it("should patch the prototype so a fresh navigator.credentials instance is patched too", () => {
    expect.assertions(1);
    new CredentialsContainer().get(defaultPasskeyGetOptions());
    expect(window.postMessage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an insecure context", () => (window.isSecureContext = false)],
    ["an opaque origin", () => (window.origin = "null")],
  ])("should leave passkey calls of %s to the browser, without asking passbolt", async (_, setUp) => {
    expect.assertions(2);
    setUp();
    await expect(navigator.credentials.get(defaultPasskeyGetOptions())).resolves.toBe("got");
    expect(window.postMessage).not.toHaveBeenCalled();
  });

  it.each([
    ["does not say it received the request", false, 500],
    ["received the request but never answers", true, 300000],
  ])("should hand the call back to the browser and cancel when the bridge %s", async (_, isReceived, timeout) => {
    expect.assertions(3);
    const result = navigator.credentials.get(defaultPasskeyGetOptions());
    const messageFromTheHook = nextMessageFromTheHook();
    if (isReceived) {
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      await flushPortMessages();
    }
    jest.advanceTimersByTime(timeout - 1);
    expect(originalGet).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await expect(result).resolves.toBe("got");
    await expect(messageFromTheHook).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
  });

  it("should still take the acknowledgement that comes in the last slice of the wait", async () => {
    expect.assertions(1);
    navigator.credentials.get(defaultPasskeyGetOptions());
    jest.advanceTimersByTime(450);
    answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
    await flushPortMessages();
    jest.advanceTimersByTime(300000 - 1);
    expect(originalGet).not.toHaveBeenCalled();
  });

  it.each([
    ["the page's timeout", 240000, 240000],
    ["3 minutes for a shorter timeout", 1000, 180000],
    ["10 minutes for a longer timeout", 3600000, 600000],
    ["5 minutes for a timeout that is not a number", "60000", 300000],
  ])("should wait for the answer %s once the bridge received the request", async (_, timeout, expected) => {
    expect.assertions(2);
    const options = defaultPasskeyGetOptions({ publicKey: { ...defaultPasskeyGetOptions().publicKey, timeout } });
    const result = navigator.credentials.get(options);
    answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
    await flushPortMessages();
    jest.advanceTimersByTime(expected - 1);
    expect(originalGet).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await expect(result).resolves.toBe("got");
  });

  it("should call the browser only once when the bridge received the request then stepped aside", async () => {
    expect.assertions(2);
    const result = navigator.credentials.get(defaultPasskeyGetOptions());
    answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
    answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
    await expect(result).resolves.toBe("got");
    jest.advanceTimersByTime(600000);
    expect(originalGet).toHaveBeenCalledTimes(1);
  });

  it("should close its port once passbolt stepped aside", async () => {
    expect.assertions(1);
    navigator.credentials.get(defaultPasskeyGetOptions());
    const closed = new Promise((resolve) => bridgePorts[0].addEventListener("close", () => resolve(true)));
    answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
    await expect(closed).resolves.toBe(true);
  });

  it.each([
    [
      "the request cannot be posted",
      () => {
        window.postMessage.mockImplementation(() => {
          throw new DOMException("The object could not be cloned.", "DataCloneError");
        });
        return defaultPasskeyGetOptions();
      },
    ],
    ["the signal is not an AbortSignal", () => defaultPasskeyGetOptions({ signal: {} })],
  ])("should hand the call back to the browser when %s", async (_, setUp) => {
    expect.assertions(2);
    const options = setUp();
    await expect(navigator.credentials.get(options)).resolves.toBe("got");
    expect(theOptionsGivenToTheBrowser(originalGet)).toBe(options);
  });

  it("should step aside even when the signal cannot remove its abort listener", async () => {
    expect.assertions(1);
    const options = defaultPasskeyGetOptions({ signal: { addEventListener: jest.fn() } });
    const result = navigator.credentials.get(options);
    answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
    await expect(result).resolves.toBe("got");
  });

  it("should reject with the abort reason, without asking passbolt, when the signal is already aborted", async () => {
    expect.assertions(3);
    const controller = new AbortController();
    controller.abort(new DOMException("The page gave up.", "AbortError"));
    const result = navigator.credentials.get(defaultPasskeyGetOptions({ signal: controller.signal }));
    await expect(result).rejects.toBe(controller.signal.reason);
    expect(window.postMessage).not.toHaveBeenCalled();
    expect(originalGet).not.toHaveBeenCalled();
  });

  it.each([
    ["before", false],
    ["after", true],
  ])(
    "should reject with the abort reason, cancel and never call the browser when the page aborts %s the bridge received it",
    async (_, isReceived) => {
      expect.assertions(3);
      const controller = new AbortController();
      const result = navigator.credentials.get(defaultPasskeyGetOptions({ signal: controller.signal }));
      const messageFromTheHook = nextMessageFromTheHook();
      if (isReceived) {
        answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
        await flushPortMessages();
      }
      controller.abort();
      await expect(result).rejects.toBe(controller.signal.reason);
      await expect(messageFromTheHook).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
      jest.advanceTimersByTime(600000);
      expect(originalGet).not.toHaveBeenCalled();
    },
  );

  describe("when the page makes a conditional get", () => {
    let browserGet;

    beforeEach(() => {
      defineWebauthnInterfaces();
      // The browser's conditional get waits for the user, and rejects with the abort reason when its signal aborts.
      originalGet.mockImplementation(
        (options) =>
          new Promise((resolve, reject) => {
            browserGet = { resolve, reject, options };
            options.signal.addEventListener("abort", () => reject(options.signal.reason));
          }),
      );
    });

    afterEach(() => {
      deleteWebauthnInterfaces();
    });

    /**
     * Start a conditional get the bridge received.
     * @param {object} [data] Fields of the options to override.
     * @returns {Promise<{result: Promise<PublicKeyCredential>, options: object}>}
     */
    const conditionalGetReceived = async (data = {}) => {
      const options = defaultPasskeyGetOptions({ mediation: "conditional", ...data });
      const result = navigator.credentials.get(options);
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      await flushPortMessages();
      return { result, options };
    };

    const passboltAnswer = {
      success: true,
      result: { action: "answer", credential: defaultAuthenticationResponseJson() },
    };

    it("should run the browser's request alongside passbolt's, with a signal of its own", async () => {
      expect.assertions(5);
      const { options } = await conditionalGetReceived({ signal: new AbortController().signal });
      expect(window.postMessage).toHaveBeenCalledTimes(1);
      expect(originalGet.mock.contexts[0]).toBe(navigator.credentials);
      expect(browserGet.options).toStrictEqual({
        mediation: "conditional",
        publicKey: options.publicKey,
        signal: expect.any(AbortSignal),
      });
      expect(browserGet.options.signal).not.toBe(options.signal);
      expect(browserGet.options.signal.aborted).toBe(false);
    });

    it("should wait for the user as long as the page keeps the request", async () => {
      expect.assertions(1);
      const { result } = await conditionalGetReceived();
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
      const stillPending = new Promise((resolve) => setImmediate(() => resolve("pending")));
      await expect(Promise.race([result, stillPending])).resolves.toBe("pending");
    });

    it("should resolve with passbolt's assertion and abort the browser's request when the user picks a passbolt passkey", async () => {
      expect.assertions(3);
      const { result } = await conditionalGetReceived();
      answerAsTheBridge(passboltAnswer);
      const credential = await result;
      expect(credential.response).toBeInstanceOf(AuthenticatorAssertionResponse);
      expect(credential.id).toStrictEqual(defaultAuthenticationResponseJson().id);
      expect(browserGet.options.signal.aborted).toBe(true);
    });

    it("should ignore the browser's rejection for the abort once passbolt answered", async () => {
      expect.assertions(1);
      // Safari rejects an aborted request with NotAllowedError instead of the abort reason.
      originalGet.mockImplementation(
        (options) =>
          new Promise((resolve, reject) => {
            options.signal.addEventListener("abort", () => reject(new DOMException("Not allowed.", "NotAllowedError")));
          }),
      );
      const { result } = await conditionalGetReceived();
      answerAsTheBridge(passboltAnswer);
      await expect(result).resolves.toBeInstanceOf(PublicKeyCredential);
    });

    it("should resolve with the browser's credential and cancel passbolt's request when the user picks from the browser's autofill", async () => {
      expect.assertions(2);
      const { result } = await conditionalGetReceived();
      const messageFromTheHook = nextMessageFromTheHook();
      browserGet.resolve("got");
      await expect(result).resolves.toBe("got");
      await expect(messageFromTheHook).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
    });

    it("should keep waiting for passbolt when the browser's request rejects while passbolt holds the request", async () => {
      expect.assertions(1);
      const { result } = await conditionalGetReceived();
      browserGet.reject(new DOMException("Not allowed.", "NotAllowedError"));
      await flushPortMessages();
      answerAsTheBridge(passboltAnswer);
      await expect(result).resolves.toBeInstanceOf(PublicKeyCredential);
    });

    it("should reject with the browser's error once passbolt steps aside after the browser's request rejected", async () => {
      expect.assertions(1);
      const { result } = await conditionalGetReceived();
      const error = new DOMException("Not allowed.", "NotAllowedError");
      browserGet.reject(error);
      await flushPortMessages();
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).rejects.toBe(error);
    });

    it.each([
      ["resolve", "resolves", "got"],
      ["reject", "rejects", new DOMException("Not allowed.", "NotAllowedError")],
    ])("should %s as the browser's request when passbolt steps aside first", async (settle, expectation, outcome) => {
      expect.assertions(2);
      const { result } = await conditionalGetReceived();
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await flushPortMessages();
      expect(browserGet.options.signal.aborted).toBe(false);
      browserGet[settle](outcome);
      await expect(result)[expectation].toBe(outcome);
    });

    it("should leave the request to the browser when the bridge does not say it received it", async () => {
      expect.assertions(2);
      const result = navigator.credentials.get(defaultPasskeyGetOptions({ mediation: "conditional" }));
      jest.advanceTimersByTime(500);
      await flushPortMessages();
      expect(browserGet.options.signal.aborted).toBe(false);
      browserGet.resolve("got");
      await expect(result).resolves.toBe("got");
    });

    it("should reject with passbolt's error and abort the browser's request when the sign-in fails after the pick", async () => {
      expect.assertions(2);
      const { result } = await conditionalGetReceived();
      answerAsTheBridge({ success: false, result: { name: "NotAllowedError" } });
      await expect(result).rejects.toMatchObject({ name: "NotAllowedError" });
      expect(browserGet.options.signal.aborted).toBe(true);
    });

    it("should reject with the abort reason and end both requests when the page aborts", async () => {
      expect.assertions(3);
      const controller = new AbortController();
      const { result } = await conditionalGetReceived({ signal: controller.signal });
      const messageFromTheHook = nextMessageFromTheHook();
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      await expect(result).rejects.toBe(controller.signal.reason);
      await expect(messageFromTheHook).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
      expect(browserGet.options.signal.aborted).toBe(true);
    });

    it("should reject with the abort reason when the signal is already aborted", async () => {
      expect.assertions(1);
      const controller = new AbortController();
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      const result = navigator.credentials.get(
        defaultPasskeyGetOptions({ mediation: "conditional", signal: controller.signal }),
      );
      await expect(result).rejects.toBe(controller.signal.reason);
    });

    it("should hand the page's options to the browser alone when the signal is not an AbortSignal", async () => {
      expect.assertions(2);
      originalGet.mockResolvedValue("got");
      const options = defaultPasskeyGetOptions({ mediation: "conditional", signal: {} });
      await expect(navigator.credentials.get(options)).resolves.toBe("got");
      expect(window.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("when passbolt answers a create request", () => {
    let focusListeners;

    beforeEach(() => {
      defineWebauthnInterfaces();
      global.document = { hasFocus: jest.fn().mockReturnValue(true) };
      focusListeners = [];
      window.addEventListener = jest.fn((type, listener) => type === "focus" && focusListeners.push(listener));
      window.document = global.document;
    });

    afterEach(() => {
      deleteWebauthnInterfaces();
      delete global.document;
      delete window.addEventListener;
      delete window.document;
    });

    /**
     * Start a create request the bridge received and passbolt showed to the user.
     * @returns {Promise<{result: Promise<PublicKeyCredential>}>} The pending result of create().
     */
    const createTakenByPassbolt = async () => {
      const result = navigator.credentials.create(defaultPasskeyCreateOptions());
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_TAKEN_ANSWER);
      await flushPortMessages();
      return { result };
    };

    it("should resolve with the credential passbolt registered, without calling the browser", async () => {
      expect.assertions(3);
      const { result } = await createTakenByPassbolt();
      answerAsTheBridge({
        success: true,
        result: { action: "answer", credential: defaultRegistrationResponseJson() },
      });
      const credential = await result;
      expect(credential).toBeInstanceOf(PublicKeyCredential);
      expect(credential.id).toStrictEqual(defaultRegistrationResponseJson().id);
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should resolve a get with the assertion passbolt signed, without calling the browser", async () => {
      expect.assertions(3);
      const result = navigator.credentials.get(defaultPasskeyGetOptions({ mediation: "optional" }));
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_TAKEN_ANSWER);
      await flushPortMessages();
      answerAsTheBridge({
        success: true,
        result: { action: "answer", credential: defaultAuthenticationResponseJson() },
      });
      const credential = await result;
      expect(credential.response).toBeInstanceOf(AuthenticatorAssertionResponse);
      expect(credential.id).toStrictEqual(defaultAuthenticationResponseJson().id);
      expect(originalGet).not.toHaveBeenCalled();
    });

    it.each([
      ["InvalidStateError", "InvalidStateError"],
      ["NotAllowedError", "NotAllowedError"],
      ["an unknown name", "NotAllowedError"],
    ])("should reject with passbolt's error %s, without calling the browser", async (name, expectedName) => {
      expect.assertions(2);
      const { result } = await createTakenByPassbolt();
      answerAsTheBridge({ success: false, result: { name } });
      await expect(result).rejects.toMatchObject({ name: expectedName });
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should reject with NotAllowedError and cancel when the user does not answer in time", async () => {
      expect.assertions(3);
      const { result } = await createTakenByPassbolt();
      const messageFromTheHook = nextMessageFromTheHook();
      jest.advanceTimersByTime(300000);
      await expect(result).rejects.toMatchObject({ name: "NotAllowedError" });
      await expect(messageFromTheHook).resolves.toEqual({ type: PASSKEY_CANCEL_TYPE });
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should wait for the page to get the focus back before handing the call to the browser", async () => {
      expect.assertions(2);
      document.hasFocus.mockReturnValue(false);
      const { result } = await createTakenByPassbolt();
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await flushPortMessages();
      expect(originalCreate).not.toHaveBeenCalled();
      focusListeners.forEach((listener) => listener());
      await result;
      expect(originalCreate).toHaveBeenCalledTimes(1);
    });

    it("should reject with the abort reason, without calling the browser, when the page aborts while waiting for the focus", async () => {
      expect.assertions(2);
      document.hasFocus.mockReturnValue(false);
      const controller = new AbortController();
      const result = navigator.credentials.create(defaultPasskeyCreateOptions({ signal: controller.signal }));
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_TAKEN_ANSWER);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await flushPortMessages();
      controller.abort();
      await expect(result).rejects.toBe(controller.signal.reason);
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should hand the call to the browser when the answer deadline passes without the focus", async () => {
      expect.assertions(2);
      document.hasFocus.mockReturnValue(false);
      const { result } = await createTakenByPassbolt();
      jest.advanceTimersByTime(1000);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await flushPortMessages();
      jest.advanceTimersByTime(300000 - 1000 - 1);
      await flushPortMessages();
      expect(originalCreate).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      await result;
      expect(originalCreate).toHaveBeenCalledTimes(1);
    });

    it("should hand the call to the browser at once when the page has the focus", async () => {
      expect.assertions(1);
      const { result } = await createTakenByPassbolt();
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toBe("created");
    });

    it("should not wait for the focus when passbolt steps aside before showing the request", async () => {
      expect.assertions(1);
      document.hasFocus.mockReturnValue(false);
      const result = navigator.credentials.create(defaultPasskeyCreateOptions());
      answerAsTheBridge(PASSKEY_RECEIVED_ANSWER);
      answerAsTheBridge(PASSKEY_STEP_ASIDE_ANSWER);
      await expect(result).resolves.toBe("created");
    });
  });
});
