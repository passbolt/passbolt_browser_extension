```mermaid
%%{init: {'theme':'neutral'}}%%
sequenceDiagram

participant Page
participant Hook as PasskeyPagePatchService (MAIN world)
participant Bridge as RelayPasskeyRequestContentScriptController (ISOLATED)
participant BridgeSvc as PasskeyBridgeContentScriptService
participant PortSvc as PasskeyBridgePortService
participant Ctrl as PasskeyRequestController
participant Policy as PasskeyRequestPolicyService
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
                Note over PortSvc: active document check; a replaced port of the document gets {action: "replaced"} and is closed
                BridgeSvc->>+Ctrl: request
                Note over Ctrl: verified origin from port.sender, size, PasskeyBridgeRequestEntity, account
                Ctrl->>+Policy: prepare(origin, request)
                Note over Policy: not the instance origin, options entity + WebauthnClientService.prepareCreate/prepareGet,<br/>rpId not the instance host, signed in, v5-passkey enabled
                Policy-->>-Ctrl: {options, rpId, clientDataJson} or throws (step aside)
                Ctrl-->>-BridgeSvc: {success, result: {action: "step-aside"}}, then disconnect
                BridgeSvc-->>-Bridge: answer, or null when "replaced" or cancelled
            end
            Bridge-->>Hook: answer (none when null)
        end
    end
    Hook->>Browser: original(options) on step-aside, ack timeout or answer timeout
    Note over Hook: page abort: reject with signal.reason, post cancel, never call the browser
end
Hook-->>-Page: the browser's result
```
