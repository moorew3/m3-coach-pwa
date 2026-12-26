# M3 Flex — local coaching intelligence foundation

This is an additive component of the existing V2 project, not a replacement app or duplicate agent. The owner's Windows host already runs the M3-FLEX motion diagnostic LocalAgent and Ollama. Its local inventory includes `qwen2.5:1.5b`, `qwen2.5:7b`, `qwen3:4b`, and `qwen2.5-coder:7b`. A real local inference test with the installed 1.5B model returned an intent in approximately four seconds. Use the small model for a constrained read-only question interpreter; do not download a new model or change the existing scheduled worker.

## Architecture and limits

Existing workout route → existing symptom/permission gate and voice command handler → existing deterministic answer → **only if an unanswered read-only question and the owner explicitly pairs**: browser adapter → authenticated loopback-only Node gateway → installed Ollama model → allowlisted intent → existing deterministic answer with actual session/log context.

The model is not a source of authoritative coaching advice. It may interpret a natural-language question; untrusted output is discarded except for a fixed intent label. Explicit temporal and domain markers correct model confusion between past recorded performance and today's planned load, hydration versus general nutrition, and next-exercise questions. The model-response flag proves a response, not classification accuracy. Never allow the model to start exercise, log performance, change a restriction, write records, diagnose, prescribe nutrition targets, or set load. No data beyond the explicitly submitted question is sent to Ollama. No authentication key, history, photo, camera frame or nutrition database is sent to the model. No gateway request body is persisted. Existing storage and approved Marcus recordings remain the source of truthful coaching. Do not promise arbitrary natural speech until the exact voice's supported real-time playback and costs are verified.

The gateway binds only to 127.0.0.1 on the computer running the Flex browser, not to a LAN/public interface. It requires the exact active Flex HTTPS origin and a process-random one-session pairing token on each request. The browser client stores it in memory, never localStorage, and does not connect automatically. CORS preflight is limited to the actual Flex origin. The gateway verifies the selected model is locally installed, uses fixed loopback Ollama URLs, rejects cloud-named models and disallows redirects. It does not change Ollama configuration; verify that the user's Ollama process is configured for local/offline inference before representing the complete workflow as offline. A synthetic response is never treated as an actual inference. This foundation does not expose the model to Sarah, a phone, or another computer. A separate owner-authorized authenticated cross-device connection is a later design problem; no public endpoint or tunnel is provisioned.

## Run and test

From the repository root on the existing Node/Ollama host:

```powershell
node --test scripts/test-local-coach-gateway.mjs
# Explicitly authorized local-model smoke; never part of cloud CI:
node scripts/test-local-coach-real-smoke.mjs --local-model-approved
$env:M3_FLEX_LOCAL_MODEL = 'qwen2.5:1.5b'
node scripts/local-coach-gateway.mjs
```

The gateway startup command prints a private ephemeral pairing token in that terminal; never paste it into chat or commit it. Stop with Ctrl+C to invalidate the token. The health route confirms only an authenticated gateway connection, not model availability. The intent route returns a fixed label and model-response flag; unavailable models return 503. No service is installed at startup by this source change.

## December 26, 2026 — actual hardware evidence

The existing 32 GB Windows host with integrated Iris Xe graphics was online and running Ollama on loopback. The 1.5B model's initial unconstrained JSON classifier misclassified previous load and subsequently missed two novel paraphrases. The 7B model produced a motivation intent but took 50.37 seconds cold; it also confused a technique question with form checking. No new models were downloaded. The corrected gateway uses an explicit JSON schema plus temporal/domain reconciliation and rejects arbitrary generated content.

The final exact gateway SHA-256 `0f6a3f1bec9a9cd1e206b18b82a2f29c936f8531b361b535d0ad29005f4889ca` matched the copy in `Documents/M3-FLEX/LocalAgent/local-coach-gateway.mjs`. Actual authenticated HTTP smoke with the installed Qwen 1.5B model on that PC passed all six fixtures: prior load 3.49s, next exercise 0.58s, hydration 0.72s, model-only pep talk 0.65s, model-only hand positioning 0.59s, symptom bypass 0s with no inference. Model output was never treated as actual performance or medical advice. Focused local test suite passed four groups: HTTP origin/pairing, size/concurrency and command gates; fixed loopback and installed-model checks/strict labels; timeout fallback; browser adapter's explicit opt-in and fixed canonical mapping. These are limited synthetic cases, not a complete conversation-quality evaluation. The smoke process closed its listener, and the prior LocalAgent scheduled diagnostic worker was not changed. No new paid service or model download. Actual production browser pairing and dynamic speech remain untested.

## Integration acceptance (draft candidate on current V2)

PR #95 is now integrated on the live V2 base. This draft wires the existing client into the Training options conversation settings without overwriting the previous context, recorder or workout engine. The following release checks remain required:

1. Keep `safetyConcern` and all existing command/permission handling before any model call. No model call for symptom reports, private preview, execution commands, or questions already answered by the existing router.
2. When the deterministic local reply explicitly cannot answer, and the user has paired, call `interpret(originalQuestion)`. Retain original question in the conversation display; pass the canonical question to the existing deterministic reply function only for an `interpreted` result. Never dispatch voice commands from a classified label. No raw model reply is displayed or spoken.
3. Preserve existing symptom hold check and cancellation on pause/stop, disconnect, new question, unmount, safety hold and voice interruption. Recheck session identity before publishing an answer. Only play already-approved matching Marcus recordings. Never synthesize arbitrary model text with an unapproved voice.
4. The actual hosted HTTPS URL must be tested on the same Windows browser with its real local-network permission/CORS restrictions. Do not claim that the secure loopback helper works on Android, mirror or glasses remotely. If Chromium denies local network requests, keep the deterministic fallback and design a local same-origin deployment, not a public Ollama tunnel.
5. Test precise nutrition logs and actual-load questions against isolated fixtures; no private owner data required for CI. Verify a live local answer with the real model and measure response time. Test stop/pause and disconnect across in-flight requests, controller abort, and missing/unavailable model. Do not make an automatic deployment, change media, or enable any new paid provider.

Current draft: explicit same-origin pairing form; one-session memory-only key, health check and disconnect, structured grounded/generic/unsupported routing, narrow read-only fitness paraphrase gate, fixed canonical labels, fresh context after inference, generation/session/permission cancellation. Eight local test groups pass (including real loopback HTTP using a synthetic classifier, not actual browser or real inference); existing unified coaching tests pass. CI must run the new tests and full build. Actual hosted HTTPS browser pairing and real installed-model acceptance still required. Arbitrary spoken replies, avatar synchronization, camera validation and private memory synchronization remain incomplete. No automatic connections or new listener installation.
