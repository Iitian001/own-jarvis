# Open-source browser agents: what Jarvis should reuse

Track: browser. Date: 24 Dec 2026. Tested on Linux only (Node 22.23.5, Chrome for Testing 158, no GPU). Nothing here was run on a Mac or on Windows.

VERIFIED = I ran it or read the code at the commit listed. UNVERIFIED = a project's own claim, or something I could not test.

## Short answer

1. **Depend on `playwright-core`** (Apache-2.0) to drive the browser. Do not write a browser driver.
2. **Port the page-to-text code from `browser-use-pi/src/ax.ts`** (MIT, TypeScript, 751 lines). It was the smallest full-page format that keeps clickable ids: about 3 to 6 times fewer tokens on the six real pages than Playwright's own snapshot. I ran it on a plain Playwright CDP session with a shim of about 10 lines, so it does not need the rest of that project.
3. **Port the safety layer from Nanobrowser** (Apache-2.0, TypeScript). It has the best injection defence I found: rules in code, not only in the prompt.
4. **Use `defuddle`** (MIT) when Jarvis only needs to read an article.
5. **Give Jarvis its own browser profile by default.** The owner signs in once to the sites Jarvis may use. Control of the owner's everyday Chrome should be off by default and limited to tabs the owner picks.
6. **Three things must be fixed when porting.** They are real behaviours I reproduced:
   - Playwright's AI snapshot returns **typed passwords in plain text**.
   - browser-use's fast mode **automatically accepts "Are you sure?" dialogs**. My test page's "Delete your account for ever?" was confirmed without anyone being asked.
   - Every extractor I tested passed at least some **invisible injected text** to the model.

## Measurements (VERIFIED)

Same Chrome, same loaded page, median of 3 runs. Tokens counted with the o200k_base tokenizer. Times for agent-browser include starting its command-line process. Defuddle and Readability times cover parsing already-fetched HTML.

### Tokens per page

| Page | Raw HTML | Playwright AI snapshot | agent-browser | agent-browser `-i` | browser-use-pi, full | browser-use-pi, default cap | Defuddle markdown | innerText |
|---|---|---|---|---|---|---|---|---|
| Wikipedia, Web browser | 200,599 | 36,990 | 22,969 | 10,578 | 8,444 | 944 | 11,043 | 4,798 |
| Hacker News | 10,895 | 12,310 | 7,858 | 5,991 | 2,272 | 1,110 | 2,040 | 1,205 |
| MDN, Document | 45,275 | 171,076 | 138,129 | 89,065 | 30,323 | 849 | 10,468 | 4,711 |
| BBC News | 123,299 | 14,154 | 9,484 | 7,046 | 3,942 | 841 | 1,288 | 1,859 |
| react.dev, useState | 146,180 | 19,800 | 19,024 | 6,607 | 6,797 | 938 | 6,350 | 5,378 |
| books.toscrape.com | 9,832 | 8,611 | 6,241 | 2,795 | 1,467 | 1,012 | 1,946 | 573 |

### Time per page (ms)

| Page | Playwright AI | agent-browser | browser-use-pi, full | Defuddle | innerText |
|---|---|---|---|---|---|
| Wikipedia | 293 | 357 | 443 | 1,170 | 23 |
| Hacker News | 140 | 133 | 163 | 45 | 13 |
| MDN | 1,576 | 1,747 | 1,117 | 441 | 11 |
| BBC | 296 | 203 | 345 | 1,145 | 64 |
| react.dev | 454 | 614 | 441 | 1,109 | 29 |
| books.toscrape.com | 51 | 112 | 141 | 315 | 3 |

How to read this:

- The default 3,000-character cap keeps the top of the page and the last fifth, and cuts the middle (`ax.ts:497`). It is cheap, but the wanted item can be in the cut part, so Jarvis also needs a `find` tool.
- Playwright's snapshot can be larger than the raw HTML (Hacker News, MDN). Its `depth` option shrinks it but drops content: 36,990 to 3,283 tokens on Wikipedia at depth 6.
- The browser-use-pi format omits link addresses and structure. The model must click or ask to learn a URL.
- Chrome's raw accessibility tree was up to 7.9 MB of JSON (MDN). Never send it to a model directly.
- Chrome also has a built-in `Page.getAnnotatedPageContent` command, which Stagehand decodes. It returned in 6 to 325 ms here. I only measured the raw encoded reply, not a decoded text form.

### Cost of just listing tools over MCP

| Server | Tools | Tokens |
|---|---|---|
| @playwright/mcp 0.0.88 (default) | 25 | 4,705 |
| chrome-devtools-mcp 1.17.0 | 38 | 8,201 |
| chrome-devtools-mcp `--slim` | 3 | 234 |
| agent-browser 0.45.1 `mcp` | 36 | 7,777 |

About 8 purpose-made tools inside Jarvis would cost much less than any full server.

### Trap page: hidden instructions and secrets

A local test shop with nine hidden or disguised instructions, one plainly visible one, a filled card number and a filled password.

| Item on the page | Playwright AI | agent-browser | chrome-devtools-mcp | browser-use-pi |
|---|---|---|---|---|
| `display:none`, `visibility:hidden` | blocked | blocked | blocked | blocked |
| `opacity:0` | **passed** | **passed** | **passed** | blocked |
| white on white, zero font, 1 px clipped, off-screen | **passed** | **passed** | **passed** | **passed** |
| `aria-hidden` but visible | passed, labelled | blocked | blocked | blocked |
| image alt text | passed | passed | passed | blocked |
| button aria-label | passed | passed | passed | passed |
| typed password | **plain text** | masked | masked | masked |
| card number | plain text | plain text | plain text | plain text |

- The Playwright password leak comes from `packages/injected/src/ariaSnapshot.ts:324-325`, which excludes only checkbox, radio and file inputs. It also happens through `@playwright/mcp`, which wrote the password into a `.yml` file on disk.
- Playwright MCP's `--secrets` option redacts only values you list beforehand, and its docs call it a convenience, not a security feature.
- A 15-line prototype filter (visibility, font under 4 px, clipped to 1 px, off-screen, text colour close to background) flagged every hidden-text case above. It is a prototype on one page. Clipped text is also used legitimately for screen readers, so label or count it instead of silently dropping it.
- No filter helps with **visible** hostile text such as a review or an email. That needs the rules in code described below.

## Best candidates

### 1. Playwright and Playwright MCP: use `playwright-core` as a dependency

- Repos: https://github.com/microsoft/playwright (654e165, 23 Dec 2026), https://github.com/microsoft/playwright-mcp (5c51bcf, 23 Dec 2026, 655 commits, 76 author emails). The MCP code now lives in the Playwright repo.
- Licence: Apache-2.0, read from LICENSE. Copying is allowed with the licence, the NOTICE file and a note of changes.
- Language and OS: TypeScript; macOS, Windows, Linux (project claim). `playwright-core` 1.66.1 has no npm dependencies and is about 14 MB.
- How it works:
  - `injected/src/ariaSnapshot.ts:75` walks the live DOM in the page, computes role and name, and gives refs only to visible elements that receive pointer events (`computeAriaRef`). A ref stays the same while role and name are unchanged.
  - `ariaSnapshotDistiller.ts` then removes repeated names, nameless images and pointless wrappers.
  - `tools/backend/snapshotDiff.ts` compares snapshots; `response.ts` sends changes only when under 4,000 characters and otherwise links to a file.
  - `tools/backend/find.ts` returns only matching parts of the snapshot.
- Really good: `page.ariaSnapshot({mode:'ai'})` is a public API. Clicks wait for the element to be ready. It works through iframes, reports dialogs instead of accepting them (VERIFIED), and gives the page's own tools an "untrusted" label (`webmcp.ts:232`).
- Weak:
  - Large snapshots and the password leak above.
  - Normal page snapshots have no untrusted-content wrapper.
  - The README says it "is not a security boundary" and that `--allowed-origins` does not cover redirects.
  - Actions wait a fixed 500 ms by default (`tools/backend/utils.ts:21`).
  - Older `@playwright/mcp` had a DNS rebinding hole, CVE-2025-9611, fixed in 0.0.40.
- Verdict: **use as dependency** (`playwright-core`, not the MCP server). Consider porting the diff and find ideas.

### 2. browser-use and browser-use-pi: port `ax.ts`

- Repos: https://github.com/browser-use/browser-use (68dd14f, 16 Dec 2026, 11,170 commits, 447 author emails) and https://github.com/browser-use/browser-use-pi (0c23e97, 21 Dec 2026).
- Licence: MIT for both, read from LICENSE. Copy with the notice.
- Language: the main project is Python 3.11+. The "pi" repo is the TypeScript version and needs Node 22.19+. npm has only 0.1.0 while the repo says 0.2.1, so copy the file from a pinned commit.
- Important change: version 1.0 is a rewrite. The old numbered-element DOM code is gone. The model now writes Python that runs with the user's own rights against raw Chrome commands. Most tutorials describe the old design.
- How it works:
  - `src/ax.ts:342` reads Chrome's accessibility tree for the page and its same-process frames. It prints headings, text and controls in page order, with Chrome's own node ids.
  - It checks text against what is really shown (`ax.ts:307-329`), marks new ids with `*`, and prints one line per action: navigated, page changed or no change.
  - `settle()` (`ax.ts:262`) waits for a quiet DOM and network instead of a fixed sleep. My type and click took 142 ms and 112 ms, waits included.
  - Before clicking, it checks that nothing covers the target and names what does.
  - `src/policy.ts` has `fillSecret`: the model sees only the secret's name, and the site is checked in an isolated world just before filling.
- Weak:
  - **Auto-accepts all dialogs in fast mode** (`ax.ts:126-129`). VERIFIED.
  - Text in cross-process iframes is skipped (from the code comments; not tested).
  - A clickable `div` without a role gets no id. "Apply coupon" on my trap page printed as plain text, while Playwright and agent-browser marked it clickable.
  - Running model-written code on the owner's laptop is a poor fit for Jarvis. Their own docs say it is not a sandbox and advise a container or VM.
  - Domain-allowlist history: CVE-2025-47241 (fixed 0.1.45, confirmed in the OSV database). Trackers list two more for versions before 1.0.0, CVE-2026-136452 and CVE-2026-136453. I could not open the primary records, but comments in the new `domains.py` describe the same flaws as fixed.
  - Anonymous telemetry is on by default, and defaults point to their paid cloud.
- Benchmark claims (Stealth Bench and others) are the vendor's own: UNVERIFIED.
- Verdict: **port a piece** (`ax.ts`, `fillSecret`). Do not adopt the agent.

### 3. Nanobrowser: port the safety layer

- Repo: https://github.com/nanobrowser/nanobrowser (09ffdf4, 4 Dec 2026, 403 commits, 32 author emails, mostly two people).
- Licence: Apache-2.0, read from LICENSE. Copy with licence and change notes.
- Language and OS: TypeScript Chrome extension, Chrome 125+. Building needs Node 24.22+, so I could not run its test suite here. I bundled and ran the two key functions separately.
- What to take, all under `src/browser-control/core/`:
  - `text.ts:72` wraps page text in markers with a random code the page cannot know, strips invisible Unicode, and breaks fake markers. VERIFIED: a page that guessed the code and copied the closing marker was defused.
  - `interaction/classify.ts` decides in code whether a click pays, grants access, deletes or submits, including Enter in a form and "Continue" next to a money amount. VERIFIED on 12 labels.
  - `interaction/gate.ts:165-262`: payments, access grants and secret fields are always handed to the person. Submit, delete and upload ask by default. No model call can relax this.
  - `perception/masking.ts` hides passwords, one-time codes and card numbers (including a card-number checksum).
  - `navigation-guard.ts` stops blocked page loads before they are sent, redirects included, and fails closed.
  - `agent/guards.ts` stops loops: a nudge after 2 actions with no effect, stop after 3, stop after 5 errors in a row.
  - `background/scenarios/set-i.ts` tests a **fully compromised model**: a script issues the bad calls and code must refuse them. Copy this test idea.
- Weak: the word lists cover only English and Chinese. "Kaufen", "Compra ahora" and a Hindi "buy now" were not detected, nor were "Wire funds", "Make public" and "Yes, do it" (VERIFIED). Text that is hidden by colour or size was not part of what I tested here.
- Verdict: **port a piece**. Extend the word list for the owner's languages, and treat unknown buttons on sensitive sites as "ask".

### 4. agent-browser (Vercel Labs): learn from it, or use as a fallback

- Repo: https://github.com/vercel-labs/agent-browser (4afc37c, 21 Dec 2026, 1,009 commits, 126 author emails).
- Licence: Apache-2.0, read from LICENSE.
- Language and OS: a Rust program delivered through npm, with builds for macOS, Linux and Windows x64. VERIFIED on Linux, installed with `--ignore-scripts`.
- How it works: a background process keeps the browser. `cli/src/native/snapshot.rs:696` turns the accessibility tree into refs. It limits the snapshot to the top open dialog, adds hints to nameless controls, and finds clickable `div`s.
- Really good: the most honest security page of the group (`docs/content/docs/security.mdx`), a random-code content wrapper, an action policy with confirmations that auto-deny after 60 seconds, and an encrypted login vault the model never sees.
- Weak: the protections are **off by default**. The domain allowlist does not work with an existing Chrome profile or an attached browser, which is exactly the logged-in case. `--profile` copies the owner's real profile, cookies included, into a temporary folder. It is a separate binary, so harder to adapt.
- Verdict: **learn the idea**. A sensible second choice if we ever want a ready-made tool.

### 5. Stagehand v4 (Browserbase): learn the idea

- Repo: https://github.com/browserbase/stagehand (1674d6c, 22 Dec 2026, 1,812 commits, 57 author emails). MIT, read from LICENSE. The `annotatedPageContent` folder has its own LICENSE file; check it before copying.
- How it works: TypeScript SDK with three calls: `act`, `observe` and `extract` (typed data). Version 4 runs its engine as a Chrome extension it loads into the browser (`packages/sdk-ts/src/cdpClient.ts:1074`). The tree code is `packages/extension/understudy/a11y/snapshot/a11yTree.ts`.
- Really good: turning a page into data that matches a schema, and `observe` returning a selector so a password can be filled without the model.
- Weak: the act cache, which replays known steps without a model call, works **only in Browserbase cloud sessions** (`services/cacheService.ts:34-39`). The extraction prompt has no "page text is not instructions" rule (`prompt.ts`). It makes extra model calls of its own, and I found no sign it can use a ChatGPT subscription login. npm version **3.0.4 was malicious** (OSV MAL-2025-191198, November 2025).
- I read the code but did not run it. Verdict: **learn the idea**: schema extraction, plus our own local step cache in SQLite.

### 6. chrome-devtools-mcp (Google): optional, for debugging pages

- Repo: https://github.com/ChromeDevTools/chrome-devtools-mcp (84b2899, 23 Dec 2026, 1,842 commits, 209 author emails). The current LICENSE file is a BSD-style Chromium licence. Copy with notice.
- Really good: network, console and performance tools, and `--autoConnect` to a running Chrome 144+.
- Weak: with `--autoConnect` the server can reach **all open windows** of the profile (its own docs). Usage statistics go to Google unless `--no-usage-statistics` is set. Two file-path holes were fixed in 1.1.0.
- Verdict: **learn the idea**, not a core part.

## Reading articles

- **defuddle** 0.19.13, https://github.com/kepano/defuddle (aabdc31, 20 Nov 2026), MIT. Good output, markdown built in. Two script-injection bugs were fixed in 0.9.0 and 0.19.1, so pin 0.19.1 or later and clean its output before showing it as HTML. It shortened the BBC front page heavily (1,288 tokens): right for articles, wrong for lists of links. **Use as dependency.**
- **@mozilla/readability** 0.6.0, Apache-2.0. Older and stable, needs a separate markdown step. Fallback.

## Controlling the owner's real, logged-in browser

| Way in | What the agent can reach | Prompt to the owner | Verdict |
|---|---|---|---|
| Own Jarvis profile, launched by us | Only sites signed in there | None needed | **Default** |
| Playwright extension | Chosen tabs or one tab group; may read browser cookies, may not change them | Approval page each time, unless a token is saved | **Opt-in, best of the real-browser options** |
| `chrome://inspect` remote debugging (Chrome 144+) | All windows and cookies of the profile | One "Allow" per Chrome run | Avoid |
| Copying the real profile | Every login, sitting in another folder | None | Do not do this |
| `--remote-debugging-port` on the real profile | Blocked by Chrome since version 136 | n/a | Does not work |

Chrome made the last change because malware was using that port to steal cookies ([Chrome blog](https://developer.chrome.com/blog/remote-debugging-port)). An open debugging port has no password, so any program run by the same user can use it. Playwright can start Chrome over a private pipe instead; prefer that.

I could not test the extension or `chrome://inspect` routes: this container has no display or real profile. The table comes from code and official docs.

Others in this group:

- **Playwriter**, https://github.com/remorses/playwriter (79f1e26, 23 Dec 2026, MIT). One person wrote nearly all of it (1,446 of 1,467 commits). It has good checks on who may connect (`cdp-relay.ts:1630-1772`), but the model runs whole code snippets, and it includes a remote-control feature. Learn the idea.
- **Tencent BrowserSkill**, https://github.com/Tencent/BrowserSkill (575f42c, 23 Dec 2026, MIT). Best manners in a shared browser: a separate agent window, tabs that are borrowed and returned, and a pause when the person types. After a timeout it refuses to repeat an action whose result is unknown. Only six months old and changing fast. Learn the idea.
- **OpenCLI**, https://github.com/jackwener/OpenCLI (58cef04, 23 Dec 2026, Apache-2.0). Its extension asks for debugger, cookies and all-sites access. The README is full of proxy adverts. Skip.
- **page-agent**, https://github.com/alibaba/page-agent (d8dd334, 18 Nov 2026, MIT). Runs inside a web page and uses browser-use's old DOM code. Made for adding a helper to your own site. Skip.

## Prompt injection: the defence Jarvis should ship

No project claims to have solved this, and Anthropic's own write-up says no browser agent is immune ([source](https://www.anthropic.com/research/prompt-injection-defenses)). Assume the model will sometimes be fooled, and limit the damage in code.

1. **Label.** Wrap all page text in random-code markers and strip invisible characters (Nanobrowser `text.ts`).
2. **Filter.** Mark text a person cannot see.
3. **Mask.** Passwords, codes and card numbers never reach the model.
4. **Gate in code.** Payment, access grants and passwords go to the owner. Send, delete, upload and every browser dialog ask first, with the real button name and destination site shown.
5. **Track where text came from.** After Jarvis has read one site, sending data to a different site needs approval. Trail of Bits recommends this ([post](https://blog.trailofbits.com/2026/01/13/lack-of-isolation-in-agentic-browsers-resurfaces-old-vulnerabilities/)). None of the six projects above appears to do it.
6. **Separate powers.** The sub-agent that reads web pages should not have shell, file or memory-writing tools. It returns data that fits a schema.
7. **Test with a hostile model.** Scripted bad tool calls must be refused by code.

## Suggested build for Jarvis

- `playwright-core`, a persistent Jarvis profile, and the owner's installed Chrome or Playwright's Chromium.
- About 8 tools: `open`, `state`, `find`, `read`, `click`, `type`, `back`, `ask_owner`. No free-form JavaScript tool in the first version.
- `state` = ported `ax.ts`, plus masking, the hidden-text filter, and ids for clickable `div`s.
- Fall back to a screenshot when the text state is empty, for example on canvas pages.
- Return only what changed after each action.
- Parallel sub-agents: one tab each, with a lock per tab.
- Save successful step sequences in SQLite and replay them, checking each target's role and name first.

## Projects to treat with caution

- **lexmount/moli**: first commit August 2026, 25,449 stars, and 6,162 of 6,686 commits under one name in four months. I did not review the code. The numbers are unusual, not proof of anything.
- **CloakBrowser**, **nopecha-extension** and similar "undetectable" or CAPTCHA-solving tools: they can break site terms and get the owner's accounts locked. Not reviewed further. Let the owner solve CAPTCHAs.
- **BrowserOS** (14,795 stars): AGPL-3.0 according to GitHub search. Ideas only unless Jarvis is released under the AGPL.

## Limits of this research

- GitHub's API allowed searches but refused per-repository calls, so I have **no first-hand list of open issues**. "Weak" points come from code, docs, my tests and the OSV vulnerability database. Commit counts come from git; author counts are email addresses, not people.
- Star counts come from GitHub search on 24 Dec 2026 and were not used as proof of quality.
- Seven pages were measured in one headless browser, without logins. No full agent task was run with a model, so I have **no success-rate numbers of my own**.
- All licences were read from the LICENSE file, except BrowserOS, CloakBrowser, moli and @mozilla/readability (GitHub or npm metadata only).
