```mermaid
%%{init: {'theme':'neutral'}}%%
sequenceDiagram

participant Page
participant Hook as PasskeyPagePatchService (MAIN world)
participant Bridge as RelayPasskeyRequestContentScriptController (ISOLATED)
participant BridgeSvc as PasskeyBridgeContentScriptService
participant PortSvc as PasskeyBridgePortService
participant Ctrl as PasskeyRequestController
participant Policy as PreparePasskeyRequestService
participant Browser as navigator.credentials (previous implementation)

Page->>+Hook: create(options) / get(options)
alt no publicKey, insecure context, opaque origin, mediation not served, uiMode, other credential types
    Hook->>Browser: original(options)
else passkey request passbolt may serve
    Hook->>Bridge: window.postMessage(request, [MessagePort])
    Note over Hook: waits 10 slices of 50 ms for the acknowledgement
    alt not a trusted message of this window, or the bridge lost its runtime id
        Note over Bridge: silent
    else
        Bridge-->>Hook: {success, result: {action: "received"}}
        Note over Hook: waits publicKey.timeout clamped to 3-10 min (5 min by default), no limit when conditional
        alt cross-origin ancestor, not plain data, too big, not well formed
            Bridge-->>Hook: {success, result: {action: "step-aside"}}
        else
            Bridge->>+BridgeSvc: relay(request, signal)
            alt more than 5 requests per second, extension gone
                BridgeSvc-->>Bridge: step-aside
            else
                Note over BridgeSvc: a pending relay of the document is ended with step-aside
                BridgeSvc->>PortSvc: runtime.connect(passbolt-passkey-bridge)
                Note over PortSvc: active document check. A replaced port of the document gets {action: "replaced"} and is closed
                BridgeSvc->>+Ctrl: request
                Note over Ctrl: verified origin from port.sender, size, PasskeyBridgeRequestEntity, account
                Ctrl->>+Policy: prepare(origin, request)
                Note over Policy: not the instance origin, options entity + WebauthnClientService.prepareCreate/prepareGet,<br/>rpId not the instance host, signed in, v5-passkey enabled
                Policy-->>-Ctrl: {options, rpId, clientDataJson} or throws (step aside)
                alt get without a passkey the site accepts
                    Ctrl-->>BridgeSvc: {success, result: {action: "step-aside"}}, then disconnect
                else conditional get with a passkey the site accepts: held, see the last diagram
                    Ctrl-->>BridgeSvc: the answer once the user picks a passkey, or step-aside when the page ends it, then disconnect
                else create or other get request: see the diagrams below
                    Ctrl-->>-BridgeSvc: the user's answer, then disconnect
                end
                BridgeSvc-->>-Bridge: answer, or null when "replaced" or cancelled
            end
            Bridge-->>Hook: answer (none when null)
        end
    end
    Hook->>Browser: original(options) on step-aside, ack timeout or answer timeout before "taken"
    Note over Hook: after "taken": step-aside waits for the tab focus, at most until the answer deadline. Answer timeout rejects NotAllowedError
    Note over Hook: page abort: reject with signal.reason, post cancel, never call the browser
end
Hook-->>-Page: the browser's result, or passbolt's credential or DOMException
```

Registration, once the policy prepared a create request:

```mermaid
%%{init: {'theme':'neutral'}}%%
sequenceDiagram

participant BridgeSvc as PasskeyBridgeContentScriptService
participant Ctrl as PasskeyRequestController
participant Pending as PendingPasskeyRequestService
participant QA as QuickAccess PasskeyCreatePage
participant CreateCtrl as CreatePasskeyController (QuickAccess worker)
participant Svc as CreatePasskeyResourceService

Ctrl->>+Pending: waitForUser(bridgePort, {requestType: "create", preparedRequest})
Note over Pending: stores the request under a new requestId, in memory
Pending->>QA: open feature=passkey-create&requestId (detached window, attached popup on Safari)
Pending-->>BridgeSvc: {success, result: {action: "taken"}} (relayed to the hook)
Note over BridgeSvc: pings the port every 25 s until the final answer
QA->>Pending: passbolt.passkey.get-pending-request(requestId)
Pending-->>QA: {rp_id, name, user_name, user_display_name} (the names the passkey is saved with)
alt QuickAccess closed or "Use another authenticator"
    Pending-->>Ctrl: {success, result: {action: "step-aside"}}
else bridge port closed (page abort, navigation, hook timeout)
    Pending->>QA: passbolt.passkey.request-ended (QuickAccess closes)
    Pending-->>Ctrl: {success, result: {action: "step-aside"}} (nobody left to answer)
else Save (user presence)
    QA->>+CreateCtrl: passbolt.passkey.create(requestId)
    Note over CreateCtrl: PasskeyUserVerificationService. UV required: org policy, else the user preference (choice screen once).<br/>Strict = passkey prompt every time, non strict = stored passphrase or unlock prompt, UV = 1.<br/>Otherwise the stored passphrase, else the usual prompt, UV = prompted (never for discouraged)
    CreateCtrl->>Svc: assertNotExcluded (metadata passkey.credential_id, no secret decrypted)
    CreateCtrl->>CreateCtrl: VerifyOrTrustMetadataKeyService
    CreateCtrl->>Pending: get(requestId) again: the page may have ended the request meanwhile
    CreateCtrl->>Svc: create(preparedRequest, userVerified, passphrase)
    Note over Svc: makeCredential, SecretDataV5PasskeyEntity, metadata passkey {rp_id, credential_id, user_handle, prf_support}<br/>and uris [page origin], ResourceCreateService (root folder), then extension results and RegistrationResponseJSON
    CreateCtrl->>Pending: settle {success, result: {action: "answer", credential}}<br/>or {success: false, result: {name: InvalidStateError | NotAllowedError}}
    CreateCtrl-->>-QA: SUCCESS (window closes) or ERROR ("already saved", error message)
    Pending-->>-Ctrl: the settled answer
end
```

Sign-in, once the policy prepared a get request whose mediation is not conditional:

```mermaid
%%{init: {'theme':'neutral'}}%%
sequenceDiagram

participant BridgeSvc as PasskeyBridgeContentScriptService
participant Ctrl as PasskeyRequestController
participant Lookup as GetOrFindPasskeysService
participant Pending as PendingPasskeyRequestService
participant QA as QuickAccess PasskeySelectPage
participant Auth as AuthenticateWithPasskeyController (QuickAccess worker)

Ctrl->>Lookup: getOrFindByRpId(rpId, allowCredentialIds)
Note over Lookup: cached resources, metadata only: v5-passkey, metadata passkey.rp_id equal to the rp id,<br/>metadata passkey.credential_id listed in a non-empty allowCredentials
alt no passkey, or resources not cached and no passphrase remembered
    Ctrl-->>BridgeSvc: {success, result: {action: "step-aside"}} (no window opened)
else
    Ctrl->>+Pending: waitForUser(bridgePort, {requestType: "get", preparedRequest, passkeys})
    Pending->>QA: open feature=passkey-get&requestId
    Pending-->>BridgeSvc: {success, result: {action: "taken"}} (relayed to the hook)
    QA->>Pending: passbolt.passkey.get-pending-request(requestId)
    Pending-->>QA: {rp_id, passkeys: [{id, name, username}]}
    alt QuickAccess closed or "Use another authenticator"
        Pending-->>Ctrl: {success, result: {action: "step-aside"}}
    else pick a passkey (user presence)
        QA->>+Auth: passbolt.passkey.authenticate(requestId, resourceId)
        Note over Auth: only a passkey the request offered, with the metadata the user picked from
        Note over Auth: passphrase as for create (UV policy). A cancelled prompt leaves the request pending,<br/>QuickAccess shows the list again
        Auth->>Auth: DecryptPasskeySecretService.findAndDecrypt (passkey marker, secret entity)
        Auth->>Auth: ValidatePasskeySecretService.validate(secret, picked metadata, rpId)<br/>(passkey rp_id and credential_id, username, userHandle from the metadata)
        Auth->>Auth: getAssertion, getGetExtensionResults (prf), buildAuthenticationResponse
        Auth->>Pending: settle {success, result: {action: "answer", credential}}<br/>or {success: false, result: {name: NotAllowedError}}
        Auth-->>-QA: SUCCESS (window closes) or ERROR (error message)
        Pending-->>-Ctrl: the settled answer
    end
end
```

Sign-in, once the policy prepared a get request whose mediation is conditional:

```mermaid
%%{init: {'theme':'neutral'}}%%
sequenceDiagram

participant Hook as PasskeyPagePatchService (MAIN world)
participant BridgeSvc as PasskeyBridgeContentScriptService
participant Ctrl as PasskeyRequestController
participant Lookup as GetOrFindPasskeysService
participant Pending as PendingPasskeyRequestService
participant CTA as In-form call-to-action (InformCallToActionController)
participant Menu as In-form menu (InformMenuController)
participant QA as QuickAccess HomePage or UsePasskeyOnThisPage
participant Auth as AuthenticateWithPasskeyController

Note over Hook: getConditionally: the browser's own conditional get runs alongside, the first answer aborts the other
Ctrl->>Lookup: getOrFindByRpId(rpId, allowCredentialIds)
alt no passkey, or resources not cached and no passphrase remembered
    Ctrl-->>BridgeSvc: {success, result: {action: "step-aside"}}
else
    Ctrl->>+Pending: hold(bridgePort, {requestType: "get", preparedRequest, passkeys})
    Note over Pending: stores the request under a new requestId, held: no window opened, no "taken" sent
    Note over BridgeSvc: pings the port every 25 s while the page is visible, sends the request again<br/>on a new port when the service worker stopped
    Pending->>CTA: passbolt.passkey.conditional-request-changed (to the call-to-actions and menus of the tab)
    Pending->>Menu: passbolt.passkey.conditional-request-changed
    CTA->>Pending: passbolt.in-form-cta.suggested-resources(fieldType, isPasskeyField), then findHeldForField
    Note over Pending: findHeldForField: the request held for the top document of the tab, bridge port open,<br/>on a username field or a field whose autocomplete holds the webauthn token
    Pending-->>CTA: the held request, its passkeys counted with the suggested resources
    Menu->>Pending: passbolt.in-form-menu.init, last-performed-call-to-action-input {type, value, isPasskeyField}, then findHeldForField
    Pending-->>Menu: passkeyRequestId and suggestedPasskeys [{id, name, username}], shown under "Passkeys"
    QA->>Pending: passbolt.passkey.get-tab-pending-requests(tabId), then findHeldInTab
    Pending-->>QA: [{id, rp_id, passkey_ids}], the same held requests
    alt page ends the request (abort, navigation, the browser's autofill answered)
        BridgeSvc-->>Pending: bridge port closed, the request settles with step-aside
    else pick a passkey in the in-form menu (user presence)
        Menu->>+Auth: passbolt.in-form-menu.use-passkey(passkeyRequestId, resourceId)
        Note over Auth: QuickAccess sends passbolt.passkey.authenticate(requestId, resourceId) to the same controller
        Note over Auth: passphrase, decryption, validation and assertion as in the sign-in diagram above,<br/>a cancelled prompt leaves the request held and the menu open
        Auth->>Pending: settle {success, result: {action: "answer", credential}}
        Auth-->>-Menu: SUCCESS (the menu closes) or ERROR
    end
    Pending->>CTA: passbolt.passkey.conditional-request-changed (the passkeys go away)
    Pending-->>-Ctrl: the settled answer
    Ctrl-->>BridgeSvc: the answer, then the bridge port closes (nobody left to answer when the page ended it)
    BridgeSvc-->>Hook: the credential (the browser's request is aborted)
end
```
