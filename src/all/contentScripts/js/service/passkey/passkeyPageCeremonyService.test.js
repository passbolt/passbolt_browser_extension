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
 * @since         5.19.0
 */
import PasskeyPageCeremonyService from "./passkeyPageCeremonyService";
import { PASSKEY_PAGE_REQUEST_OUTCOME } from "./passkeyPageChannelService";
import {
  defaultPasskeyCreateOptions,
  defaultPasskeyGetOptions,
  defaultAuthenticationResponseJson,
  defaultRegistrationResponseJson,
  defineWebauthnInterfaces,
  deleteWebauthnInterfaces,
} from "./passkeyPagePatchService.test.data";

/**
 * How a request to passbolt ended, as the channel service resolves it.
 * @param {string} outcome The outcome.
 * @param {object} [data] Fields to override.
 * @returns {object}
 */
const requestOutcome = (outcome, data = {}) => ({
  outcome,
  credential: null,
  errorName: null,
  taken: false,
  answerDeadline: null,
  ...data,
});

describe("PasskeyPageCeremonyService", () => {
  let service, channelService, requests, credentials, originalCreate, originalGet;

  /**
   * End the last request sent to passbolt, as the channel service would.
   * @param {object} outcome How the request ended.
   */
  const endTheRequest = (outcome) => requests[requests.length - 1].resolve(outcome);

  /**
   * Let the promises already settled run their callbacks.
   * @returns {Promise<void>}
   */
  const flushPromises = async () => {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    requests = [];
    // As the real one: rejects with the abort reason when the signal aborts.
    channelService = {
      request: jest.fn(
        (request, { signal, answerTimeout }) =>
          new Promise((resolve, reject) => {
            if (signal?.aborted) {
              reject(signal.reason);
              return;
            }
            signal?.addEventListener?.("abort", () => reject(signal.reason));
            requests.push({ request, signal, answerTimeout, resolve });
          }),
      ),
    };
    service = new PasskeyPageCeremonyService(channelService);
    credentials = { name: "the page's navigator.credentials" };
    originalCreate = jest.fn().mockResolvedValue("created");
    originalGet = jest.fn().mockResolvedValue("got");
    window.origin = "https://localhost";
    window.isSecureContext = true;
  });

  afterEach(() => {
    delete window.origin;
    delete window.isSecureContext;
    jest.useRealTimers();
  });

  describe("::get and ::create, calls passbolt does not serve", () => {
    it("should leave calls that are not about passkeys to the browser, without asking passbolt", async () => {
      expect.assertions(3);
      await expect(service.get(originalGet, credentials, { password: true })).resolves.toBe("got");
      expect(originalGet.mock.calls).toStrictEqual([[{ password: true }]]);
      expect(channelService.request).not.toHaveBeenCalled();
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
      expect.assertions(3);
      const options = build();
      const original = requestType === "get" ? originalGet : originalCreate;
      await service[requestType](original, credentials, options);
      expect(channelService.request).not.toHaveBeenCalled();
      expect(original.mock.calls[0][0]).toBe(options);
      expect(original.mock.contexts[0]).toBe(credentials);
    });

    it.each([
      ["an insecure context", () => (window.isSecureContext = false)],
      ["an opaque origin", () => (window.origin = "null")],
    ])("should leave passkey calls of %s to the browser, without asking passbolt", async (_, setUp) => {
      expect.assertions(2);
      setUp();
      await expect(service.get(originalGet, credentials, defaultPasskeyGetOptions())).resolves.toBe("got");
      expect(channelService.request).not.toHaveBeenCalled();
    });
  });

  describe("::get and ::create, modal calls passbolt serves", () => {
    beforeEach(() => {
      defineWebauthnInterfaces();
      global.document = { hasFocus: jest.fn().mockReturnValue(true) };
      window.addEventListener = jest.fn();
    });

    afterEach(() => {
      deleteWebauthnInterfaces();
      delete global.document;
      delete window.addEventListener;
    });

    it.each([
      ["a get without mediation", "get", () => defaultPasskeyGetOptions()],
      ["an optional get", "get", () => defaultPasskeyGetOptions({ mediation: "optional" })],
      ["a required get", "get", () => defaultPasskeyGetOptions({ mediation: "required" })],
      ["a create without mediation", "create", () => defaultPasskeyCreateOptions()],
      ["an optional create", "create", () => defaultPasskeyCreateOptions({ mediation: "optional" })],
      ["a get with a signal", "get", () => defaultPasskeyGetOptions({ signal: new AbortController().signal })],
      ["a get with an undefined password member", "get", () => defaultPasskeyGetOptions({ password: undefined })],
    ])("should ask passbolt for %s, with the request and the page's signal", (_, requestType, build) => {
      expect.assertions(2);
      const options = build();
      service[requestType](jest.fn(), credentials, options);
      expect(channelService.request).toHaveBeenCalledTimes(1);
      expect(requests[0]).toMatchObject({
        request: { requestType, mediation: options.mediation, publicKey: options.publicKey },
        signal: options.signal,
      });
    });

    it.each([
      ["the page's timeout", 240000, 240000],
      ["3 minutes for a shorter timeout", 1000, 180000],
      ["10 minutes for a longer timeout", 3600000, 600000],
      ["5 minutes for a timeout that is not a number", "60000", 300000],
    ])("should give passbolt %s to answer", (_, timeout, expected) => {
      expect.assertions(1);
      const options = defaultPasskeyGetOptions({ publicKey: { ...defaultPasskeyGetOptions().publicKey, timeout } });
      service.get(originalGet, credentials, options);
      expect(requests[0].answerTimeout).toBe(expected);
    });

    it.each([
      ["get", "got"],
      ["create", "created"],
    ])(
      "should hand a %s back to the browser with the page's options when passbolt steps aside",
      async (requestType, result) => {
        expect.assertions(3);
        const options = requestType === "get" ? defaultPasskeyGetOptions() : defaultPasskeyCreateOptions();
        const original = requestType === "get" ? originalGet : originalCreate;
        const call = service[requestType](original, credentials, options);
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE));
        await expect(call).resolves.toBe(result);
        expect(original.mock.calls).toStrictEqual([[options]]);
        expect(original.mock.contexts[0]).toBe(credentials);
      },
    );

    it("should pass the browser's rejection through to the page", async () => {
      expect.assertions(1);
      const error = new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
      originalGet.mockRejectedValue(error);
      const call = service.get(originalGet, credentials, defaultPasskeyGetOptions());
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE));
      await expect(call).rejects.toBe(error);
    });

    it("should resolve a create with the credential passbolt registered, without calling the browser", async () => {
      expect.assertions(3);
      const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
      endTheRequest(
        requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, {
          credential: defaultRegistrationResponseJson(),
          taken: true,
        }),
      );
      const credential = await call;
      expect(credential.response).toBeInstanceOf(AuthenticatorAttestationResponse);
      expect(credential.id).toStrictEqual(defaultRegistrationResponseJson().id);
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should resolve a get with the assertion passbolt signed, without calling the browser", async () => {
      expect.assertions(3);
      const call = service.get(originalGet, credentials, defaultPasskeyGetOptions({ mediation: "optional" }));
      endTheRequest(
        requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, {
          credential: defaultAuthenticationResponseJson(),
          taken: true,
        }),
      );
      const credential = await call;
      expect(credential.response).toBeInstanceOf(AuthenticatorAssertionResponse);
      expect(credential.id).toStrictEqual(defaultAuthenticationResponseJson().id);
      expect(originalGet).not.toHaveBeenCalled();
    });

    it.each([
      ["InvalidStateError", "InvalidStateError"],
      ["NotAllowedError", "NotAllowedError"],
      ["an unknown name", "NotAllowedError"],
      [null, "NotAllowedError"],
    ])("should reject with passbolt's error %s, without calling the browser", async (errorName, expectedName) => {
      expect.assertions(3);
      const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.FAILED, { errorName, taken: true }));
      await expect(call).rejects.toBeInstanceOf(DOMException);
      await expect(call).rejects.toMatchObject({ name: expectedName });
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should reject with NotAllowedError when the user does not answer passbolt in time", async () => {
      expect.assertions(2);
      const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT, { taken: true }));
      await expect(call).rejects.toMatchObject({ name: "NotAllowedError" });
      expect(originalCreate).not.toHaveBeenCalled();
    });

    it("should hand the call to the browser when passbolt does not answer in time before showing the request", async () => {
      expect.assertions(1);
      const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.TIMED_OUT, { taken: false }));
      await expect(call).resolves.toBe("created");
    });

    it("should reject with the abort reason, without calling the browser, when the page aborts", async () => {
      expect.assertions(2);
      const controller = new AbortController();
      const call = service.get(originalGet, credentials, defaultPasskeyGetOptions({ signal: controller.signal }));
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      await expect(call).rejects.toBe(controller.signal.reason);
      expect(originalGet).not.toHaveBeenCalled();
    });

    describe("when passbolt showed the request, then steps aside", () => {
      let focusListeners;

      beforeEach(() => {
        document.hasFocus.mockReturnValue(false);
        focusListeners = [];
        window.addEventListener = jest.fn((type, listener) => type === "focus" && focusListeners.push(listener));
      });

      it("should wait for the page to get the focus back before handing the call to the browser", async () => {
        expect.assertions(2);
        const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, { taken: true }));
        await flushPromises();
        expect(originalCreate).not.toHaveBeenCalled();
        focusListeners.forEach((listener) => listener());
        await call;
        expect(originalCreate).toHaveBeenCalledTimes(1);
      });

      it("should reject with the abort reason, without calling the browser, when the page aborts while waiting for the focus", async () => {
        expect.assertions(2);
        const controller = new AbortController();
        const call = service.create(
          originalCreate,
          credentials,
          defaultPasskeyCreateOptions({ signal: controller.signal }),
        );
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, { taken: true }));
        await flushPromises();
        controller.abort();
        await expect(call).rejects.toBe(controller.signal.reason);
        expect(originalCreate).not.toHaveBeenCalled();
      });

      it("should hand the call to the browser when the answer deadline passes without the focus", async () => {
        expect.assertions(2);
        const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
        const answerDeadline = Date.now() + 299000;
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, { taken: true, answerDeadline }));
        await flushPromises();
        jest.advanceTimersByTime(299000 - 1);
        await flushPromises();
        expect(originalCreate).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        await call;
        expect(originalCreate).toHaveBeenCalledTimes(1);
      });

      it("should hand the call to the browser at once when the page has the focus", async () => {
        expect.assertions(1);
        document.hasFocus.mockReturnValue(true);
        const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, { taken: true }));
        await expect(call).resolves.toBe("created");
      });

      it("should not wait for the focus when passbolt steps aside before showing the request", async () => {
        expect.assertions(1);
        const call = service.create(originalCreate, credentials, defaultPasskeyCreateOptions());
        endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE, { taken: false }));
        await expect(call).resolves.toBe("created");
      });
    });
  });

  describe("::get, conditional calls", () => {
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
     * Start a conditional get.
     * @param {object} [data] Fields of the options to override.
     * @returns {{result: Promise<PublicKeyCredential>, options: object}}
     */
    const conditionalGet = (data = {}) => {
      const options = defaultPasskeyGetOptions({ mediation: "conditional", ...data });
      return { result: service.get(originalGet, credentials, options), options };
    };

    const passboltAnswer = requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.ANSWERED, {
      credential: defaultAuthenticationResponseJson(),
    });

    it("should run the browser's request alongside passbolt's, with a signal of its own and no answer limit", () => {
      expect.assertions(6);
      const { options } = conditionalGet({ signal: new AbortController().signal });
      expect(originalGet.mock.contexts[0]).toBe(credentials);
      expect(browserGet.options).toStrictEqual({
        mediation: "conditional",
        publicKey: options.publicKey,
        signal: expect.any(AbortSignal),
      });
      expect(browserGet.options.signal).not.toBe(options.signal);
      expect(browserGet.options.signal.aborted).toBe(false);
      expect(requests[0].signal).toBe(browserGet.options.signal);
      expect(requests[0].answerTimeout).toBeNull();
    });

    it("should resolve with passbolt's assertion and abort the browser's request when the user picks a passbolt passkey", async () => {
      expect.assertions(3);
      const { result } = conditionalGet();
      endTheRequest(passboltAnswer);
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
      const { result } = conditionalGet();
      endTheRequest(passboltAnswer);
      await expect(result).resolves.toBeInstanceOf(PublicKeyCredential);
    });

    it("should resolve with the browser's credential and end passbolt's request when the user picks from the browser's autofill", async () => {
      expect.assertions(2);
      const { result } = conditionalGet();
      browserGet.resolve("got");
      await expect(result).resolves.toBe("got");
      expect(requests[0].signal.aborted).toBe(true);
    });

    it("should keep waiting for passbolt when the browser's request rejects while passbolt holds the request", async () => {
      expect.assertions(1);
      const { result } = conditionalGet();
      browserGet.reject(new DOMException("Not allowed.", "NotAllowedError"));
      await flushPromises();
      endTheRequest(passboltAnswer);
      await expect(result).resolves.toBeInstanceOf(PublicKeyCredential);
    });

    it("should reject with the browser's error once passbolt steps aside after the browser's request rejected", async () => {
      expect.assertions(1);
      const { result } = conditionalGet();
      const error = new DOMException("Not allowed.", "NotAllowedError");
      browserGet.reject(error);
      await flushPromises();
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE));
      await expect(result).rejects.toBe(error);
    });

    it.each([
      ["resolve", "resolves", "got"],
      ["reject", "rejects", new DOMException("Not allowed.", "NotAllowedError")],
    ])("should %s as the browser's request when passbolt steps aside first", async (settle, expectation, outcome) => {
      expect.assertions(2);
      const { result } = conditionalGet();
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.STEPPED_ASIDE));
      await flushPromises();
      expect(browserGet.options.signal.aborted).toBe(false);
      browserGet[settle](outcome);
      await expect(result)[expectation].toBe(outcome);
    });

    it("should reject with passbolt's error and abort the browser's request when the sign-in fails after the pick", async () => {
      expect.assertions(2);
      const { result } = conditionalGet();
      endTheRequest(requestOutcome(PASSKEY_PAGE_REQUEST_OUTCOME.FAILED, { errorName: "NotAllowedError" }));
      await expect(result).rejects.toMatchObject({ name: "NotAllowedError" });
      expect(browserGet.options.signal.aborted).toBe(true);
    });

    it("should reject with the abort reason and end both requests when the page aborts", async () => {
      expect.assertions(3);
      const controller = new AbortController();
      const { result } = conditionalGet({ signal: controller.signal });
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      await expect(result).rejects.toBe(controller.signal.reason);
      expect(browserGet.options.signal.aborted).toBe(true);
      expect(requests[0].signal.aborted).toBe(true);
    });

    it("should reject with the abort reason when the signal is already aborted", async () => {
      expect.assertions(1);
      const controller = new AbortController();
      controller.abort(new DOMException("The page gave up.", "AbortError"));
      const { result } = conditionalGet({ signal: controller.signal });
      await expect(result).rejects.toBe(controller.signal.reason);
    });

    it("should hand the page's options to the browser alone when the signal is not an AbortSignal", async () => {
      expect.assertions(3);
      originalGet.mockResolvedValue("got");
      const options = defaultPasskeyGetOptions({ mediation: "conditional", signal: {} });
      await expect(service.get(originalGet, credentials, options)).resolves.toBe("got");
      expect(originalGet.mock.calls).toStrictEqual([[options]]);
      expect(channelService.request).not.toHaveBeenCalled();
    });
  });
});
