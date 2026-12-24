# Track: chatgpt-auth
24 Dec 2026. Lab: `/tmp/claude-0/s/764899734250/scratchpad/lab/chatgpt-auth` (called LAB below).
Tested: `@openai/codex` 0.180.0 and `@openai/codex-sdk` 0.180.0; source tag `rust-v0.180.0`, commit cc8ab2e.
VERIFIED = I ran it, or read it in the primary source cited. "Fake" = my local Responses server, not OpenAI.

## 1. Answer
**Use OpenAI's official "Sign in with ChatGPT" (SIWC) plan-usage flow, and call the public Responses API directly from our own server.** It launched after most advice on this topic was written, and it changes the original plan: the Codex binary is no longer needed for chat.

- The cookbook names our case: plan usage "is available to open-source projects, **personal projects that run locally**, and selected private apps". No approval, client secret or API key is needed.
- One small client covers the ChatGPT plan, a normal OpenAI API key, and every other provider with a Responses endpoint.
- We fully own persona, tools, history, approvals and concurrency.
- Keep `codex app-server` as an **optional** engine for coding jobs. It can run on the same SIWC token. It adds about 417 MB on Linux.

**Not tested: a real signed-in model call.** I had no account and was told not to sign in. The first real sign-in by the owner is the main remaining check (section 11).

## 2. What is allowed (quotes)
| Source | Quote |
|---|---|
| [Cookbook](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt) | "The ChatGPT plan usage integration described here is available for open-source tools and personal projects that run locally. If you're building a paid or remotely hosted app, join the waitlist" |
| [SIWC overview](https://developers.openai.com/siwc/token-sharing-open-source) | "These docs explain ChatGPT plan usage for open-source and locally hosted apps." |
| [App-server docs, Auth endpoints](https://learn.chatgpt.com/docs/app-server) | "If you've built a local or open-source application using Codex app-server authentication, you can continue using it, though we recommend migrating to Sign in with ChatGPT ... App-server authentication has never been permitted for commercial or hosted services." |
| [Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) | "Use the public Responses API endpoint above for this ChatGPT plan usage flow; do not point it at ChatGPT's `backend-api` endpoints." |
| [SIWC Terms, effective 4 Nov 2026](https://openai.com/policies/sign-in-with-chatgpt-terms/) s.1 | "Any persistent storage of Authentication Tokens must be local and under the user's control, not in a remote or managed environment." |
| Same, s.3.1 | "Requests must originate from the user's local runtime or a remote runtime only that user controls." |
| Same, s.3.1 | "Requests must be for the authenticated user and arise from their activity or expressly authorized automations or background processes. **Obtain express consent before background use.**" |
| Same, s.3.1 | "Use the user's plan only for the application they connected. **Do not provide general-purpose API access for other tools or unrelated requests.**" |
| Same, s.3.1 | Must not enable "Pooling, transferring, reselling, gifting, or sharing ChatGPT plan usage", or "rotating accounts, or otherwise bypassing usage limits". |

**Clearly allowed:** one owner, own laptop, own account, SIWC flow, including scheduled jobs the owner has switched on.
**Clearly not allowed:** hosting it for others, sharing the token, rotating accounts, or re-exposing the plan as an OpenAI-compatible endpoint for other tools.
**Permitted but discouraged:** app-server's own ChatGPT login. The text speaks to apps already built this way, so a new app on it is less clear.
**Avoid:** calling `chatgpt.com/backend-api` ourselves.
**Unclear:**
- Plans. The quickstart says Plus and Pro. [ChatGPT docs](https://learn.chatgpt.com/docs/sign-in-with-chatgpt) say Go, Plus, Pro and Business. Handle `subscription_sharing_user_not_eligible`.
- OpenAI calls this a preview, so limits and rules can move.

**Product rules that follow:** an explicit owner switch for background, scheduled and proactive work (off by default); tokens stay on disk locally and never reach the browser; use the app's own name at sign-in; show "Using ChatGPT plan" and a "Manage usage" link to https://chatgpt.com/settings/usage ([UI guidelines](https://developers.openai.com/siwc/ui-ux-guidelines)).

## 3. SIWC protocol (VERIFIED in docs and discovery document)
Discovery: https://auth.openai.com/.well-known/openid-configuration

1. Save a stable host ID once: `urn:uuid:<uuid4>`.
2. Listen on `http://127.0.0.1:<port>/auth/callback`. The port may vary; the path must not. Do not use `localhost`.
3. Open `https://auth.openai.com/api/accounts/authorize` with `client_id=dynamic_agent_client`, `agent_name_hint`, `ext_agent_host_id`, PKCE S256, `state`, `nonce`, `resource=https://api.openai.com/v1` and scope `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`.
4. The callback returns `code`, `state` and an **issued `client_id`** (`oaiapp_...`). Save it and reuse it for later sign-ins.
5. Exchange at `/api/accounts/oauth/token`, verify the ID token, and check that scope `chatgpt.tokens.use.direct` was granted.
6. Access tokens last 1 hour, refresh tokens 30 days, and **refresh tokens rotate**, so serialise refreshes.
7. Models: `GET https://api.openai.com/v1/models` returns `models[]` with `slug`, `display_name`, `visibility`.
8. Turns: `POST https://api.openai.com/v1/responses`, always `store:false` and `stream:true`. Success only on `response.completed`.

**Limits** ([preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)):
- No hosted image generation, file search, code interpreter, computer use, hosted MCP or `tool_search`.
- No audio or video input, no transcription API, no Files upload.
- Do not send `temperature`, `top_p`, `max_output_tokens`, `metadata`, `truncation`, `user`, or `previous_response_id` over HTTP.
- Function tools must sit inside a `namespace` (or an `additional_tools` input item).
- Web search is allowed "subject to model and account/workspace policy".
- I found no documented endpoint for remaining plan usage; link to the settings page.

**Consequences:** voice needs separate speech-to-text and text-to-speech, and image creation needs another provider or section 5.

### What I ran
`LAB/client/siwc.ts` is written from the public docs. I did not copy OpenAI's DevKit: its licence is [noncommercial](https://github.com/openai/sign-in-with-chatgpt-devkit/blob/main/LICENSE), and `@siwc/local` is not on npm.
- **Real endpoint, signed out:** our URL was accepted: HTTP 302 to `auth.openai.com/log-in`, no error. Stopped there. (`transcripts/05-siwc-probe.txt`)
- **Fake issuer, full loop:** sign-in, forged callback rejected (400), file mode 600, session survives restart, tool turn, 10 concurrent refreshes made 1 refresh call, dead refresh token asks for sign-in, re-sign-in reuses the client ID, sign-out clears tokens. (`05-siwc-fake.txt`)
- **100 parallel direct streams:** 100 of 100 completed, 100 concurrent upstream, 2.4 s, 103 MB. (`07-parallel.txt`, fake)

## 4. codex app-server (VERIFIED by running it)
**Transports:** stdio JSONL (default), Unix socket, and WebSocket. Docs call WebSocket "experimental and unsupported". The CLI help labels the whole `app-server` command `[experimental]`. Use stdio.
**Protocol:** JSON-RPC 2.0 without the `jsonrpc` field. Send `initialize`, then `initialized`. The server also sends requests to us (approvals, tool calls).
**Schema:** `codex app-server generate-ts --out DIR [--experimental]` and `generate-json-schema`. Generated in LAB: 849 stable files, 1040 with experimental.

| Call, signed out | Result |
|---|---|
| `account/read` | `{"account":null,"requiresOpenaiAuth":true,...}` |
| `account/rateLimits/read`, `account/usage/read` | error -32600, authentication required |
| `model/list` | Works; bundled catalog, 12 models. Default `gpt-6.3-astra`; efforts `low` to `max`, plus `ultra`/`persistent` on some |
| `account/login/start` `{type:"chatgpt"}` | `loginId` and `authUrl` (callback `127.0.0.1:1455`); also requests `api.connectors.*` scopes, more than SIWC |
| `account/login/start` `{type:"chatgptDeviceCode"}` | `https://auth.openai.com/codex/device` plus a one-time code. Docs: the owner must first enable device codes in ChatGPT security settings |
| `account/login/cancel`, `account/logout` | Work. Cancel also emits `account/login/completed` with `success:false` |
| Close stdin | Clean exit, code 0, about 10 ms |

**Turn events (fake):** `turn/started` > `item/started` > `item/reasoning/summaryTextDelta` > `item/agentMessage/delta` (repeated) > `item/completed` > `thread/tokenUsage/updated` > `turn/completed` (`completed`, `interrupted` or `failed`).
Also verified: image input, `effort`, `outputSchema`, `thread/inject_items`, `turn/interrupt` (ack 2-10 ms, upstream aborted), usage limit reported as `codexErrorInfo:"usageLimitExceeded"`, and stored-thread resume in a new process.

**Approvals and sandbox:** an escalated command sent `item/commandExecution/requestApproval`. Decline left no file; accept created it. In `workspace-write`, a write outside the workspace and a network call both failed. Sandbox modes: `read-only`, `workspace-write`, `danger-full-access`. Only Linux was run.

### Replacing the coding persona and tools
| Setup | What the model sees |
|---|---|
| Defaults | Shell, apply_patch, sub-agents, clock and more. 27 KB first request |
| Features switched off in config | Our tools, but `exec`, `wait`, `apply_patch` and MCP helpers remain. 14.5 KB |
| **`isolatedDynamicTools:true`** | **Only our persona and our tools. 2.3 KB** |

`isolatedDynamicTools` needs `ephemeral:true`, `environments:[]`, both `baseInstructions` and `developerInstructions`, and standalone functions. It has no MCP and no resume, so we store history and re-seed it with `thread/inject_items`. It is experimental.

**Gotcha:** every listed GPT-6.x and 5.6 model is `code_mode_only` in the bundled catalog. In normal threads our tools are reachable only from JavaScript inside `exec`; a direct call returned "unsupported call: weather". Fix: isolated mode, or `features.code_mode.direct_only_tool_namespaces=["jarvis"]`.
**Gotcha:** `-c` is marked deprecated and exits with code 1 on some fields that `config.toml` accepts. Write `config.toml` in our own `CODEX_HOME`.

### Dynamic tools or MCP
- **Dynamic tools:** simplest, in-process, full control. Documented as **experimental**.
- **MCP (stdio or HTTP):** the stable, documented route. Stdio tested. A tool marked `destructiveHint` raised `mcpServer/elicitation/request`; decline blocked it, accept ran it. HTTP was not run.
- With direct Responses calls neither is needed: tools are plain functions and approvals are our own code.

### Built-in web search and images
- **Web search on a custom provider:** `gpt-5.5` sent the hosted `web_search` tool. `gpt-6.2-sol` sent none, even with `web_search="live"`. `gpt-5.5` also sent `tool_search`, which SIWC says will fail.
- **Images:** app-server offers its image tool only with Codex's own ChatGPT or OpenAI sign-in, not on the Free plan and not on a custom provider (`core/src/tools/spec_plan.rs:1086-1118`). Docs say it uses `gpt-image-2` and burns included limits 3-5x faster. Not run; needs an account.
- **Voice:** `thread/realtime/*` is experimental. Its WebSocket route requires an API key (`core/src/realtime_conversation.rs:2552-2575`). A WebRTC route exists; whether it works on a ChatGPT login is UNVERIFIED. Do not plan around it.

## 5. Which integration
| Option | Verdict |
|---|---|
| **SIWC + direct Responses** | **Default.** Documented for personal local apps; no binary; full control |
| app-server on the SIWC token | **Optional coding engine.** Documented by OpenAI ([guide](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)) |
| app-server with its own ChatGPT login | Optional fallback for plan-based images and rate-limit readings. OpenAI recommends migrating away |
| `@openai/codex-sdk` | No. Starts a `codex exec` process per turn (about 1 s here); its types expose no login, approval callback or custom tools |
| Direct `chatgpt.com/backend-api` | No. OpenAI's SIWC docs say not to |

**Token renewal for app-server:** OpenAI's guide restarts the process with a new `ACCESS_TOKEN`. I also verified, against the fake, that `[model_providers.<id>.auth] command=...` picks up a rotated token with no restart.

## 6. Concurrency for a swarm
- **One app-server process, 50 isolated agents:** 50 of 50 completed, each with its own tool answer, 50 concurrent upstream streams, 224 MB. (fake)
- **Direct client:** 100 parallel streams (section 3).
- **The real limit is the plan.** The [pricing page](https://learn.chatgpt.com/docs/pricing) estimates local messages per five hours on Plus: 17-180 for GPT-6.2 Sol, 18-150 for GPT-6.3 Astra, **350-3,000 for GPT-6 Luna**. Pro currently has no five-hour limit; weekly limits may apply. All SIWC apps share this allowance.
- Suggested default (judgement): 4 to 6 workers on Luna, a stronger model for the lead, a per-mission budget, and a stop-all on `subscription_sharing_usage_limit_exceeded`.

## 7. Other providers
Codex custom providers accept `wire_api = "responses"` only; the [config reference](https://learn.chatgpt.com/docs/config-file/config-reference) says it is "the only supported value". So Codex cannot cover chat-completions-only providers, and **we need our own adapters.**

Unauthenticated probe of `POST <base>/responses` against a bogus path, today. This shows the route exists, not that it is compatible:

| Has a Responses route | None at that base URL | Inconclusive |
|---|---|---|
| xAI, Groq, OpenRouter, Mistral, Together, Fireworks | Anthropic, Gemini (OpenAI-compatible base), Cerebras | DeepSeek (401 for any path) |

Build two adapters: **Responses** (done, `LAB/client/responses.ts`) and **Chat Completions** (to do). Probe on "Add provider" and store which one works.

## 8. Install across systems
npm pulls one prebuilt binary per platform through optional dependencies: macOS, Linux and Windows, each x64 and arm64 (`@openai/codex/package.json`).

| Platform | Download | Unpacked |
|---|---|---|
| macOS arm64 | 148 MB | 389 MB |
| Linux x64 | 163 MB | 436 MB |
| Windows x64 | 173 MB | 515 MB |

- Windows runs natively; docs say to use the native Windows sandbox by default and WSL only when needed. Paths of `codex.exe` and the macOS binary were checked in the npm tarballs; **only Linux was run**.
- Spawn the native binary, not the `.cmd` shim. `resolveCodexBinary()` does this.
- Never install with `--omit=optional`.
- **Pin the exact version:** at least 12 stable releases shipped between 2 and 23 December.
- Give it a private `CODEX_HOME`, so it does not touch the owner's own Codex login.

The default path (SIWC + direct) needs none of this, only Node 22+.

## 9. Files to reuse (all in `LAB/client`, type-checks clean)
| File | Use |
|---|---|
| `siwc.ts` | Sign-in, refresh, sign-out. **Reuse** |
| `responses.ts` | Streaming turn, parallel tool loop, abort, errors. **Reuse** |
| `codex-app-server.ts` | Typed stdio client; refuses unknown server requests. **Reuse** if the coding engine is built |
| `provider.ts` | Codex provider config and feature switches |
| `fake-responses.ts` | Fake Responses server for tests. **Reuse** |
| `mcp-server.mjs` | Tiny MCP server for tests |
| `01-auth-probe.ts` ... `07-parallel-direct.ts` | Runnable demos, e.g. `npx tsx client/05-siwc.ts` |
| `lab.ts` | Lab-only paths and proxy settings; do not ship |

Transcripts: `LAB/transcripts`. Schemas: `LAB/schema-stable`, `LAB/schema-experimental`, `LAB/schema-json`. Saved docs and terms: `LAB/docs-fetched`.

## 10. Known gaps in the reusable code
- `siwc.ts` stores tokens in a 0600 file (the docs' own example). File modes do not protect on Windows; consider the OS keychain. It handles one account and assumes one server process.
- `responses.ts` has no retry or backoff, no idle timeout and no history compaction. It runs tools in parallel, so approval gates belong inside each tool's `run`.
- The fake server is my reading of the event format. Text, reasoning, function calls, 429 and abort are covered; hosted web search events are not.

## 11. First checks with the owner's account
1. Sign in, confirm the consent screen shows plan usage, and list models.
2. One plain turn, then one tool turn with the `jarvis` namespace.
3. One turn with `web_search`, and one with an image.
4. Confirm usage appears under ChatGPT Settings > Usage, and set a weekly cap for the app there.
