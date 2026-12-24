# Track: providers ("add base URL + API key")

Date: 24 Dec 2026. Lab: `/tmp/claude-0/s/764899734250/scratchpad/lab/providers/`. No real provider was called with a key; every streaming result below is against a local fake server, plus keyless probes of real endpoints. VERIFIED = I ran it or read it in the primary source named. UNVERIFIED = judgement, or not reproduced.

## 1. Recommendation

1. One small contract, `Brain`, is the only thing the HUD, voice, swarm and approvals see. Two implementations: `CodexBrain` (ChatGPT subscription, runs its own loop) and `ApiBrain` (any URL + key, Jarvis runs the loop). `FallbackBrain` chains them.
2. Inside `ApiBrain`, use the Vercel AI SDK (`ai` 7.1.x + provider packages) as the wire layer only: one `streamText` call per model step, tools declared **without** `execute`, no built-in multi-step loop, no UI hooks. Jarvis runs tools, approvals and history.
3. Always inject our own `fetch` (`pinnedFetch`): pinned to one origin and one network class, no redirects. This is a security requirement: with the default fetch an `x-api-key` header followed a cross-origin redirect in my test.
4. Jarvis owns the transcript. Provider-native messages (signatures, encrypted reasoning) are replayed only to the brain that wrote them; on a switch, older turns become one quoted text transcript.
5. Keys: one random master key in the OS keychain, AES-256-GCM blobs in SQLite bound to the provider's origin; 0600 key file when there is no keychain, with the UI saying so.

Working prototype (182 lines at first pass, slightly more now; type-checks with `tsc --strict`): `sdk/contract.ts`, `sdk/net.ts`, `sdk/providers.ts`, `sdk/codex-brain.ts`. Treat it as a reference to rewrite with tests, not production code.

## 2. AI SDK v7 vs a small own adapter

I wrote both and ran the same scenarios: `sdk/fake.ts` (server), `sdk/sdk-test.ts`, `sdk/own.ts` + `own-test.ts`. The fake drips bytes in 1-11 byte pieces, so UTF-8 characters, SSE lines and JSON are all cut mid-way.

| Scenario (chat-completions unless noted) | AI SDK | Own adapter (83 dense lines) |
|---|---|---|
| 2 parallel calls, interleaved argument deltas, emoji/CJK split mid-character | ok | ok |
| No `index`; both calls on index 0; missing id; blank/null id and repeated name | ok | ok |
| Empty arguments; trailing whitespace; `finish_reason:"stop"` with calls; no `[DONE]`; CRLF; comment lines | ok | ok |
| Truncated JSON arguments (`length`) | call flagged `invalid`, not run | flagged, not run |
| Arguments sent as an object instead of a string | **stream fails** with validation error | ok |
| Server ignores `stream:true` and returns plain JSON | **fails**: "ended without a finish reason" | ok |
| `reasoning_content` replay (DeepSeek), `thought_signature` replay (Gemini compat) | ok | ok |
| `reasoning_details` replay (OpenRouter) | plain compat package **loses it**; OpenRouter's own package ok for known formats | ok |
| `<think>` tags split over chunks | needs `extractReasoningMiddleware`, then ok | not handled |
| Error object inside a 200 stream | ok, retryable flag set | ok |
| Clean EOF without finish | error, good | error, good |
| Dropped socket | **throws from the iterator**, not an `error` part | error event |
| Error text for xAI, Mistral, plain text and HTML bodies | generic "Unauthorized"; real text only in `responseBody` | readable |
| Responses: interleaved parallel calls + encrypted reasoning replay | ok **only with `store:false`**; default sends `item_reference`, which a stateless server rejects | ok |
| Anthropic: thinking signature, 2 tool results in one message, mid-stream `overloaded_error` | ok | ok |
| Unknown new SSE event type | emits an `error` part and carries on | ignored |
| Abort at 200 ms | server saw the close within 4 ms | aborted |
| Stalled stream | `timeout.chunkMs` works | not built |

Why not the own adapter, given how well it did: I wrote it against dialects I already knew, on a fake I also wrote. The hard part is vendor drift, and it is large right now:

- OpenAI: from GPT-5.4 Chat Completions does not do tool calling with reasoning effort other than `none`; GPT-6 Astra and 6.1 Sol need Responses for tools. VERIFIED https://developers.openai.com/api/docs/guides/migrate-to-responses
- Anthropic: API version `2026-10-21` removes temperature/top_p/top_k; most current models return 400 for `thinking: enabled` or `disabled`; thinking text is omitted by default. VERIFIED https://platform.claude.com/docs/en/api/versioning.md and .../thinking/reference/configuration.md. The SDK sent `adaptive` + `effort` for `claude-opus-5-6` and `enabled` + budget for `claude-haiku-4-5`, matching that table. VERIFIED (`t4.ts`)
- DeepSeek: with `tools`, `reasoning_content` must be sent back in all later requests or the API answers 400. VERIFIED https://api-docs.deepseek.com/guides/thinking_mode
- xAI: Chat Completions deprecated; Responses is the way. Docs now use `api.grok.com`; `api.x.ai` still answered (401) today. VERIFIED https://docs.x.ai/developers/model-capabilities/legacy/chat-completions.md + probe
- The SDK's tool-delta tracker alone is 634 lines of correlation rules. VERIFIED `@ai-sdk/provider-utils/src/streaming-tool-call-tracker.ts`

Costs of the SDK, so they are accepted knowingly:
- Churn: 201 stable 7.x releases between 25 Jun and 23 Dec 2026. Pin exact versions, commit the lockfile, upgrade on purpose with the scenario suite as the gate. VERIFIED (npm)
- `ai` pulls in `@ai-sdk/gateway` and Vercel OIDC helpers. A model passed as a **string** goes to Vercel's gateway; always pass a model object. VERIFIED (dependency tree; SDK docs use string ids)
- Import cost 137 ms and about 36 MB RSS for the first six packages. VERIFIED. All sampled packages publish provenance attestations; `npm audit` clean today. VERIFIED

If the SDK ever becomes a burden, `own.ts` shows the exit is small: only `ApiBrain`'s inner call changes.

### Traps to code around (reproduced unless marked)
1. `providerOptions: { openai:{store:false}, xai:{store:false} }`: privacy, and stateless servers (Ollama's Responses is stateless only, VERIFIED docs).
2. Ignore an `error` part only if it is a validation error for an event type we do not know. For a **known** type it means lost data. My first filter was too broad and hid a dropped encrypted-reasoning item.
3. Wrap iteration in try/catch as well as handling `error` parts.
4. Parse `APICallError.responseBody` for the human message.
5. Pass `maxOutputTokens` for Anthropic; unknown ids are capped at 4096 with a warning.
6. (Not reproduced.) Pass a dummy `apiKey` when none is set, otherwise the packages look for environment variables. (UNVERIFIED by test; intent of `loadApiKey`.)
7. Run tools only after the step finished cleanly. With the SDK's own `execute`, my dropped-socket case did not execute the call, but owning the loop makes this a guarantee.
8. Vendor packages are stricter than the compat one: `@ai-sdk/mistral` crashed on a `choices: []` usage chunk, `@ai-sdk/xai` discards items missing `status`. Use them only for the vendor's own URL; any custom URL uses `openai-chat`.

## 3. Presets

| Preset | Base URL | Dialect / package | Model list |
|---|---|---|---|
| OpenAI (key) | `https://api.openai.com/v1` | `openai-responses` | `/models` (ids only, UNVERIFIED) |
| Anthropic | `https://api.anthropic.com/v1` | `anthropic` | `/models?limit=1000`, includes capabilities, input/output limits, lifecycle |
| Gemini | `https://generativelanguage.googleapis.com/v1beta` | `google` (native) | `/models`, header `x-goog-api-key`, paged |
| OpenRouter | `https://openrouter.ai/api/v1` | `openrouter` | `/models` (489 models, modalities, tools, price) |
| Groq | `https://api.groq.com/openai/v1` | `groq` | `/models` |
| xAI | `https://api.x.ai/v1` or `https://api.grok.com/v1` | `xai` (Responses) | `/models`; `/language-models` adds modalities |
| DeepSeek | `https://api.deepseek.com` | `deepseek` | `/models` |
| Mistral | `https://api.mistral.ai/v1` | `mistral` | `/models` with capabilities |
| Together | `https://api.together.ai/v1` | `together` (its package defaults to api.together.xyz; both answered) | `/models`, may be a bare array (UNVERIFIED) |
| Ollama | `http://localhost:11434/v1` | `openai-chat` | `/v1/models`; `POST /api/show` for `capabilities` |
| LM Studio | `http://localhost:1234/v1` | `openai-chat` | `/v1/models`; `/api/v1/models` adds vision, tool use, context, loaded |
| Anything else | typed | `openai-chat`, switchable to Responses or Anthropic | `/models`, or type the model id by hand |

Findings that change the Test button:
- **OpenRouter's `/models` is public**: it returned 200 without a key. Listing models proves nothing; call `/key` too. VERIFIED (probe)
- Error bodies differ per vendor: OpenAI `{error:{message}}`, xAI `{code,error:"..."}`, Mistral `{detail}`, Together plain text, Gemini 403 with a `status` field. VERIFIED (probes)
- Ollama's default context is 4096 tokens and the OpenAI-style API cannot raise it; the docs say to set `OLLAMA_CONTEXT_LENGTH` or a Modelfile. A Jarvis prompt with tools can overflow that, so show a warning on the Ollama preset. `tool_choice` and image URLs are not supported there (base64 images are). VERIFIED https://docs.ollama.com/faq.md, https://docs.ollama.com/api/openai-compatibility.md
- `:cloud` Ollama models leave the laptop even though the URL is localhost. Label them. VERIFIED https://docs.ollama.com/api/authentication.md

**Test sequence**: connect + list -> one-word chat -> one tool call -> (vision role) a tiny image. Each step reports ok, ms and a plain sentence. Prototype covers the first three; the image step is not built. "Answers but will not call tools" is a warning, not a failure: such a model may be `fast` but not `chat` or `swarm`.

Capabilities are tri-state: true, false, unknown. Unknown comes from ids-only lists; fill it from the test result and let the owner override.

## 4. Interfaces

```ts
// contract.ts: the only file the rest of Jarvis imports
type Block = { type:'text'; text:string } | { type:'image'; mediaType:string; data:string };
type ToolDef = { name:string; description:string; inputSchema:object; risk:'safe'|'ask' };
type ToolResult = { ok:boolean; content:Block[] };
type ToolRunner = (c:{callId:string;name:string;input:unknown}, signal:AbortSignal) => Promise<ToolResult>; // approval happens in here
type ErrorKind = 'auth'|'quota'|'rate-limit'|'overloaded'|'context-too-long'|'model-not-found'|'unsupported'|'network'|'blocked-address'|'bad-request'|'aborted'|'unknown';
type BrainError = { kind:ErrorKind; message:string; status?:number; retryAfterMs?:number; providerId:string };

type BrainEvent =
  | { type:'text'|'reasoning'; delta:string }
  | { type:'tool-start'; callId:string; name:string; input:unknown }
  | { type:'tool-end'; callId:string; ok:boolean }
  | { type:'approval'; id:string; title:string; detail:unknown }
  | { type:'usage'; input?:number; output?:number }
  | { type:'switched'; from:string; to:string; because:BrainError }
  | { type:'end'; reason:'done'|'length'|'refused'|'aborted'|'error'|'max-steps'; error?:BrainError };

type TurnInput = { conversationId:string; input:Block[]; instructions:string; tools:ToolDef[];
  runTool:ToolRunner; approve:(r:{title:string;detail:unknown})=>Promise<boolean>;
  signal:AbortSignal; effort?:'low'|'medium'|'high' };

interface Brain { id:string; label:string; ownsLoop:boolean; ownsHistory:boolean;
  run(t:TurnInput): AsyncIterable<BrainEvent>;   // one turn, however many model steps
  dispose?(): Promise<void>; }

// settings
type Dialect = 'openai-responses'|'openai-chat'|'anthropic'|'google'|'openrouter'|'groq'|'xai'|'deepseek'|'mistral'|'together';
type ProviderConfig = { id:string; label:string; dialect:Dialect; baseURL:string;
  net:'public'|'loopback'|'lan'; keyRef:string|null; keyLast4?:string };
type ModelInfo = { id:string; label:string; context?:number; maxOutput?:number;
  vision?:boolean; tools?:boolean; reasoning?:boolean; source:'api'|'manual' };
type Role = 'chat'|'fast'|'vision'|'swarm';
type RoleMap = Record<Role, { brain:string; model:string }[]>;   // first = primary, rest = fallbacks
type Turn = { brain:string; msgs:unknown[] };                    // native messages, tagged by author
```

The event union above is condensed; `contract.ts` has the exact text.

## 5. Codex app-server as a Brain (tested, no sign-in)

I ran the real `codex` 0.180.0 app-server with a custom model provider pointing at the fake Responses server. VERIFIED (`codex-test.ts`, `codex-test2.ts`, `iso.ts`):
- Two parallel Jarvis tools were called through `item/tool/call`, run by our `ToolRunner`, and the turn finished, all through the same `Brain` interface.
- `turn/interrupt` ended the turn in 17 ms, and the upstream request closed.
- A default thread sends about 24 KB and brings Codex's own tools (`exec_command`, `write_stdin`, `view_image`, `web_search` and more), even in `read-only`.
- With `isolatedDynamicTools:true, ephemeral:true, environments:[]` plus both `baseInstructions` and `developerInstructions`, the request dropped to **2 KB and only our tool**. `thread/inject_items` seeded earlier conversation. This is the mode to use for "Jarvis on ChatGPT": our personality, our tools, our approvals, our transcript.
- `model/list` answered without sign-in (12 models, with input modalities), so the picker can be filled from it.

Limits: `dynamicTools` and `item/tool/call` are documented as experimental and need `experimentalApi:true` (VERIFIED https://learn.chatgpt.com/docs/app-server). `isolatedDynamicTools` appears only in the generated experimental types; I did not find it in the parts of the docs I read. Pin the Codex version, and keep the default-thread mode as a fallback. Custom providers in Codex speak Responses only, so do not route Groq, Mistral and the rest through Codex. Real ChatGPT sign-in, plan limits and real model behaviour: UNVERIFIED here (see the chatgpt-auth track).

AI SDK also ships an experimental Codex "harness" adapter, but its docs list its runtime as a sandboxed CLI. Direct app-server is simpler for a laptop. VERIFIED `ai/docs/03-ai-sdk-harnesses/05-harness-adapters.mdx`

## 6. Roles and fallback

- Each role is an ordered list. Suggested default once ChatGPT is signed in: `chat` = Codex then an API model; `fast`, `vision`, `swarm` = owner's pick, else inherit `chat`.
- Switch only on auth, quota, rate limit, overload, network, missing model, unsupported or context errors, and **only before any text was shown or any tool started**. Otherwise Jarvis repeats itself or repeats an action. Tested: 429 -> second provider; dead port -> second provider; failure after text -> no switch.
- A failed brain cools down for `retry-after`, else 30 s, or 10 min for auth/quota.
- Always emit `switched`, so the HUD can say who is answering. The switch can also cost money (subscription -> paid key), so ask once before a paid fallback is enabled.
- Interruptions keep the user's words plus the partial reply marked `[interrupted]`; needed for voice barge-in. Tested.
- Cross-provider handover: tested DeepSeek -> Responses -> DeepSeek -> Anthropic -> Anthropic. Replaying raw foreign history to the strict DeepSeek fake failed; the transcript form passed.

## 7. Keys at rest, honestly

Design: `@napi-rs/keyring` 2.1.3 holds one 32-byte master key; SQLite holds `v1|iv|tag|ciphertext`, with `providerId|origin` as authenticated data. Tested: changing the base URL's origin makes the stored key undecryptable, so nobody can repoint a provider at their own server and harvest the key; the owner must retype it.

- `keytar` (last publish Jul 2025, repo under the `atom` org) is not a good base. Status of the repo as archived: UNVERIFIED here.
- Linux trap: the library **silently falls back to the kernel keyring, which does not survive a reboot**. Pin `{linux:{store:'secret-service'}}`. VERIFIED (its README). With gnome-keyring under D-Bus, set and read back from a second process worked; without D-Bus it throws `PlatformFailure`, and the code falls to the key file. VERIFIED
- macOS and Windows were not tested here. UNVERIFIED

What this protects: copied databases, backups, synced folders, screen shares, accidental commits, and a stolen laptop with disk encryption on.
What it does not: any program running as the owner. On macOS the keychain trusts the `node` program, not our script (Apple DTS: for a scripting language "the main executable is always the same", https://developer.apple.com/forums/ , search-result quote, thread not opened). In key-file mode the key sits next to the lock; that is obfuscation plus file permissions. Say so in Settings: "Stored in your system keychain" or "Stored in a private file on this computer; anyone who can use your account can read it". An optional passphrase (scrypt) is a later extra. Also accept `env:NAME`.

Jarvis's own shell tool runs as the same user, so a prompt-injected command could read the key file. Deny that path in the tool and strip key variables from child environments; approval remains the real barrier.

Suggest that owners create a dedicated, spend-capped key per provider.

## 8. Never send keys to the browser

- The key travels once, browser -> server, in a POST body. No endpoint returns it; the UI shows only `last4`.
- All model calls happen on the server; the browser gets `BrainEvent`s.
- `scrub()` removes the key from any vendor error before logging or display. Tested. Do not log request headers.
- Local API needs, since any web page can reach localhost: exact `Host` allow-list (stops DNS rebinding), `Origin` check on HTTP and WebSocket, and a per-install session token. Not tested in this track.
- Provider settings are never exposed as a model tool.

## 9. SSRF with owner-typed URLs

The owner may legitimately target localhost, so "block private addresses" is wrong. Instead, classify at save time, pin, and re-check at connect time:

| Class | Rule |
|---|---|
| public | https only |
| loopback | http allowed (Ollama, LM Studio) |
| lan (private, ULA, CGNAT/Tailscale) | allowed after a one-time "this is a device on my network" tick; http warns that the key travels unencrypted |
| link-local/metadata, 0.0.0.0, multicast, reserved | always refused |

`pinnedFetch` refuses other origins, refuses redirects, and checks the resolved IP inside undici's `connect.lookup`. Tested: decimal/hex/IPv4-mapped forms of 127.0.0.1 are recognised; 169.254.169.254 (also IPv4-mapped) refused; a name saved as public that later resolves to 127.0.0.1 refused; http to a public host refused.

The motivating result (VERIFIED, `t3.ts`): the SDK with Node's default fetch followed a 307 to another origin and **delivered the custom `x-api-key` header there** (`Authorization` was stripped). Anthropic and Gemini use such custom headers.

Notes: use undici's own `fetch` with undici's `Agent`; the custom agent ignores `HTTPS_PROXY`, so owners behind a proxy need a setting for it (not built). Local models can be slow to first token, so allow 10 minutes there and 2 minutes for hosted ones.

## 10. Build order

1. `contract.ts`, `pinnedFetch`, vault, provider table + API, with the tests above ported to `node:test`.
2. `ApiBrain` with `openai-chat`, `openai-responses`, `anthropic`; then `google` and `openrouter`; then the vendor packages.
3. Test button and model picker. 4. `CodexBrain` in isolated mode. 5. Roles and fallback.
6. When the owner has keys: a `doctor` command that runs the Test sequence for each configured provider. This is the first real-world check and must happen before calling any preset "supported".

## 11. Not verified

Real replies from any provider; Gemini native package against any server (only constructed and type-checked); images were checked only as request bodies; macOS/Windows keychains; real ChatGPT login; Together's list shape; the Ollama and LM Studio apps themselves; cost tracking.
