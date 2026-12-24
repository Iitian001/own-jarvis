# Jarvis screen control: the design to build

24 Dec 2026. **VERIFIED** = I ran it in this container, or it cites a primary source. **UNVERIFIED** = not run, or from memory.
All my runs were on Linux X11 (Xvfb 1920x1080, openbox, real Chromium, GTK apps). **Nothing ran on a real Mac, real Windows or Wayland. No real model was used.** The "owner" was simulated from the display's non-injected mouse and keyboard.

## 1. Decisions

1. **Two lanes.** *Browser lane:* Jarvis's own Chrome window through CDP. *Desktop lane:* other apps.
2. **Desktop hands = `@trycua/cua-driver` 0.85.0.** This settles the conflict. robotjs has no accessibility tree, and the prototype has no Mac or Windows reader. cua-driver ships both, and it worked behind our review and guard here.
3. **Keep from `screen-hands`:** the guard process, the gate, the page reader and the Linux input watcher. **Drop** robotjs and the Linux typing code (it has a bug, section 2).
4. **Keep from `screen-brain`:** the streaming loop, `expect` checks, settle and macros. **Replace its rules file.** Its word list let all 34 risky or unclear button labels I tried through when they stood outside a form.
5. **New: one door with "known harmless, or ask".** Clicks by name, clicks by pixel, Enter, Space, shortcuts, typing and address changes all pass the same check. The known hole is closed on Linux in both lanes.
6. **Build the browser lane first.** It needs no system permission, does not move the owner's mouse, and is the best-tested part.

## 2. What the challenge found

### Claims that held (all re-run, VERIFIED)
| Claim | Re-run |
|---|---|
| `screen-hands` safety, 18 checks | 18/18. Owner nudge to pause: p50 1.4 ms, max 8.3 (n=40), 0 actions after. Frozen hands killed in 3 to 5 ms, or 155 ms by Esc twice |
| Loop across GTK app, Chrome and terminal | All checks pass. Page read as text 4.3 ms, native read 48 ms (earlier run said 23), JPEG of whole screen 23 ms |
| `screen-brain` desktop tests and rule tests | 18/18 and 7/7, with a scripted model |

### Claims that failed (VERIFIED)
| Claim | What happened | Fix |
|---|---|---|
| "Risky-button word list, with form structure as backup" | Outside a form, `Senden`, `Bezahlen`, `भेजें`, `Checkout`, `Cancel subscription`, `Restart now`, and a link named `Send` all ran without asking | Unknown means ask |
| "Terminals are blocked" | Alacritty, kitty, Ghostty, WezTerm, Hyper, foot, Windows console and Remote Desktop were not | Longer list, and default-ask behind it |
| "Unfamiliar recipients ask" | `bob@x.io` passed because the owner had said `annabob@x.io` | Match whole values only |
| "Typing 20/20 intact" | True only on a fresh display. The code borrows spare keys and never returns them: 16 free, then 3, then **a crash in the middle of typing**. It also damaged cua-driver's emoji typing until the keymap was reset | Do not use it |
| Click, then type | First letters lost in 4 to 12 of 20 tries, because typing began before the field had focus. With a 40 ms wait: 20/20 | Wait until the field really has focus |
| Stop words | "please stop", "ok stop", "hey jarvis stop" were ignored. "pause the music" stopped the task | See rule 14 |

Also: the guard throws an unhandled `EPIPE` after killing the hands. Harmless there, but handle it.

### cua-driver against our own hands (same GTK app, VERIFIED)
| | cua-driver | Prototype |
|---|---|---|
| Press by name | 58 ms, pointer does not move | 0.5 ms |
| Click by pixel | 40 ms, 10/10 landed | 0.4 ms |
| Read the window | 97 ms (18 ms on a small window, including the rule check) | 47 ms |
| Fill a field directly | 10 ms, 10/10 with accents and Chinese | 1 ms |
| Type 25 plain characters | 4 ms | 6 ms |
| Type text with 14 unusual characters | 3.2 s, 20/20 | 3 ms, but 8 to 16 of 20 |
| Full-screen picture | 114 ms PNG | 23 ms JPEG |
| Refuses an outdated target | Yes, clear error | Only after a pause |
| Mac and Windows accessibility | Included (UNVERIFIED here) | **Does not exist** |
| Asks before Send or Delete | **No. It pressed both** | By name only |
| Owner takeover | None of its own. In our guard: p50 1.1 ms, max 9.0 (n=20), 0 keys after, 0 false pauses in 1.5 s | Built in |

The prototype is faster, but 40 to 100 ms is small beside a model reply of one second or more. Coverage decides it.

**Rules for using cua-driver**
- Create it with `embedded: true`, inside the hands process only, so that killing the process kills it.
- `get_window_state` with `full_output: true, include_screenshot: false`. Only this returns a rectangle per control. **`frame` is in screen pixels, not window pixels.** I got this wrong at first: the check then described one control while the click hit another. Acceptance test 4 exists for this.
- Press by `element_token`. Use a pixel only when there is no token.
- On Linux avoid background pixel, key and scroll routes. Two refused here, and its source can create a second pointer device (`mpx_owner.rs`) that our guard could take for the owner.
- Its tree has no focus information that I found, so bare Enter always asks in this lane.
- Do not use it for web pages: one Chromium read took about 1.5 s (`oss-screen.md`).
- Telemetry variable off, exact version pinned, never the AGPL `cua-perception` add-on.

## 3. Architecture

```
Jarvis server (has the owner session)          Hands process (one, killable)
  planner loop --- Action ------------------->  Door: resolve -> review -> approval -> re-check -> act
  approval card <- NeedsOwner ----------------   |- BrowserLane (CDP, own Chrome profile)
  owner's click -> answer(id, yes) ---------->   |- DesktopLane (cua-driver)
  Stop button --- kill ----------------------> Guard process (own process, watches real input,
                                                kills hands, releases held keys and buttons)
```

- The model, sub-agents, skills and macros get one tool, `screen.act`. None of them can import a lane.
- One task holds the hands at a time. Other agents queue.
- The guard is a child of the hands. If either dies or freezes, no action happens (VERIFIED on X11).

### Packages
| Package | Use | Note |
|---|---|---|
| `playwright-core` 1.66.1 | Start Chrome, CDP session | Own profile: Chrome 136+ ignores debugging on the default one ([Chrome](https://developer.chrome.com/blog/remote-debugging-port)) |
| `@trycua/cua-driver` 0.85.0 | Desktop lane | MIT; parts MPL-2.0. About 33 MB here |
| `koffi` 3.5.1 | Guard's system calls | MIT |
| `node-screenshots` 0.2.9 | Pictures when text is not enough | Wrap in try/catch |
| `sharp` 0.35.6 | Crop, blur, JPEG | |

Not used: robotjs, nut.js, get-windows, screenshot-desktop. `uiohook-napi` is only a fallback: it cannot tell our input from the owner's, and without a display it aborts Node, so it must stay in a child process.

### Interfaces
```ts
// packages/screen/src/types.ts
export type Lane = 'browser' | 'desktop';
/** `ref` comes from the latest look(). Pixels are screen pixels (desktop) or viewport pixels (browser). */
export type Target = { ref: string } | { x: number; y: number };
export type Action =
  | { do: 'press'; at: Target; button?: 'left' | 'right'; count?: 1 | 2 }
  | { do: 'type'; into: Target; text: string; replace?: boolean }
  | { do: 'keys'; chord: string[] }
  | { do: 'scroll'; at?: Target; dy: number }
  | { do: 'open'; url: string }
  | { do: 'focusApp'; windowId: string };                    // drag: not in v1

/** What code found at the target, read again at the moment of acting. Never written by the model. */
export interface Fact {
  lane: Lane; app: string; url?: string; title: string;
  role: string; name: string; labels: string[];              // every label: accessible AND visible
  editable: boolean; multiline: boolean; secret: boolean; disabled: boolean;
  href?: string; expands?: boolean; inForm?: boolean; search?: boolean;
  submits?: 'get' | 'post' | 'search';
  content?: string;                                          // what would be sent
  opaque: boolean;                                           // canvas, cross-site frame, nothing found
  id: string;                                                // same control, same place
}
export type Kind = 'pay' | 'delete' | 'system' | 'send' | 'recipient' | 'form' | 'keyboard' | 'new site' | 'unknown';
export type Verdict =
  | { level: 'go' } | { level: 'ask'; kind: Kind; why: string }
  | { level: 'handoff'; why: string } | { level: 'block'; why: string };
export function review(a: Action, f: Fact, p: Policy): Verdict;   // pure, no I/O
export interface Policy {
  mode: 'careful' | 'auto'; autoKinds: ReadonlySet<Kind>; autoPlaces: string[]; autoUntil?: number;
  ownerSaid: string;                                         // the owner's own words only
  allowedHosts: ReadonlySet<string>; blockedApps: RegExp; ownPort: number;
}
export interface Card {                                      // built by code, never by the model
  id: string; kind: Kind; why: string; where: string; what: string; content?: string;
  shotJpeg?: Uint8Array; expiresAt: number;
}
export interface Door {
  look(o?: { picture?: boolean }): Promise<Look>;            // Look has text, refs, epoch
  act(a: Action, epoch: number, approvalId?: string): Promise<Done>;   // throws NeedsOwner | Refused | Halted
}
/** Lives on the server, behind the owner's page session. Not in any tool list. */
export interface OwnerChannel {
  answer(cardId: string, yes: boolean): Promise<boolean>;
  start(): void; resume(): void; stop(): void; kill(): void; setMode(p: Partial<Policy>): void;
}
export interface LaneDriver {                                // two implementations; only Door imports them
  look(): Promise<Look>;
  fact(a: Action): Promise<Fact>;                            // hit test, or the focused control for keys
  emit(a: Action, f: Fact, signal: AbortSignal): Promise<void>;
  capabilities(): Promise<Record<'read' | 'act' | 'capture' | 'watchOwner', 'works' | `needs: ${string}`>>;
}
export interface OwnerWatch {                                // inside the guard, one per OS
  start(on: (e: { kind: 'move' | 'press' | 'key'; key?: number; down?: boolean; t: number }) => void): void;
  releaseAll(): string[];
}
```

### Order inside `act()`
1. Gate is running, guard has answered within 500 ms, and `epoch` is current. A pause raises the epoch, so old plans die.
2. No card is open. While a card waits, **every** action is refused, so Jarvis's own mouse cannot press "Allow".
3. Read the `Fact`. Run `review()`.
4. With an approval: use it up first, then compare the SHA-256 of action + fact + content. Any difference is refused.
5. Without one, on `ask`: create the card and stop.
6. For a pixel click: move, read the fact again, refuse if it changed.
7. Check the gate once more, act, write the log.

## 4. Safety rules enforced in code

| # | Rule | Status |
|---|---|---|
| 1 | A control runs only if known harmless: text field, tab, list item, same-site link, search, menu opener, form tick box, or its **whole** label is on a short safe list (Close, Back, Search and so on, in several languages). Everything else asks | Tested |
| 2 | Same check by name, pixel, Enter or Space. Enter on a focused button counts as pressing it | Tested by pixel, Enter, Space. By-name uses the same function |
| 3 | Enter in a text field asks, except in a real search box | Tested |
| 4 | Shortcuts: only Tab, Esc, arrows, Home/End, Page keys, F5 and Ctrl or Cmd + A, C, F, Z. Paste and Ctrl+Enter ask | Tested in part |
| 5 | Line breaks are inserted as text in multi-line web fields, so a chat box does not send. In one-line fields they are refused | Tested |
| 6 | No typing unless a text field is the target. Loose letters are shortcuts | Tested |
| 7 | Passwords, one-time codes, card numbers and keys: the owner types them | Tested |
| 8 | Recipients, phone numbers and links the owner did not say must be confirmed | Tested |
| 9 | Off limits: terminals, password managers, system settings, permission prompts, remote desktops, Jarvis's own page | Terminal and own page tested. The lab matched window titles; the build must match the real program name too |
| 10 | Unknown spots ask: canvas, cross-site frames, transparent covers, nameless icons | Tested |
| 11 | An approval works once, for that control, page and content, and expires (2 min) | Tested, with shorter times |
| 12 | Second wall in our own Chrome: a form POST that changes page is stopped at the network unless a yes was just used | Tested |
| 13 | Owner input pauses. Esc twice stops for good. Stop button and Ctrl+Alt+Shift+Esc kill | Tested on X11 |
| 14 | Spoken stop: a short phrase **containing** stop, halt, freeze, abort or the owner's own words (such as "ruko") stops now. "Pause" and "cancel" count only alone. A false stop is cheap | To build |
| 15 | The model may raise a risk, never lower it. Page text is data | By design |
| 16 | Macros pass the same door every time. Approvals are never saved in a macro | To build into the door |

**Fit with `agent.md`:** `go` = R1. `unknown`, `form`, `keyboard`, `new site`, `recipient`, `send` = R2. `pay`, `delete`, `system` = R3.
**Auto mode:** chosen by the owner, for named apps or sites, with an end time. It lets `unknown`, `form`, `keyboard` and `new site` through. `pay`, `delete`, `system`, `send` and `recipient` still ask, and handoffs and blocks still hold. (That `send` still asks and passwords are still left alone: tested. Limiting it to places and time: to build.) `agent.md` says every R2 asks once outside text is read, which on a screen is always. This is therefore a deliberate, narrow exception, and the owner should be told so when switching it on.

### Proof that the hole is closed (VERIFIED)
- `cc/attack.ts`: **72 of 72 checks pass**, repeated in several runs. It covers pixel clicks, Enter, Space, shortcuts, hover swaps, shadow DOM, frames, zero-width letters, a misleading label, auto mode and approval abuse, on a web page and a GTK app.
- **Control run:** the web part of the same script with `review()` switched off recorded 30 harmful or forbidden effects (sent, deleted, paid, opened a blocked address). So the test really detects harm. The control run then stopped with an error, so the native part has no control run yet.
- `cc/cua-door.ts`: 11 of 11 with cua-driver supplying facts and hands, both by pixel and by token.
- Time to decide: p50 about 2 ms, p95 7 to 17 ms with our readers. With cua-driver p50 18 to 26 ms, max 89 ms.

### What it costs the owner
On six public pages, 54 of 474 visible controls (11%) would ask, plus 36 links to other sites. A normal task touches few of them. Treat this as a rough figure: about half were Wikipedia contents links, and I later allowed plain in-page links but could not re-measure all sites. Reduce questions with per-site "always allow this button" grants for R2 kinds only.

## 5. Support by system

| | Linux X11 | Windows 10/11 | macOS 13+ | Linux Wayland |
|---|---|---|---|---|
| Browser lane | **Tested** | Untested, same code | Untested, same code | Untested, same code |
| Read and press native apps | **Tested** (GTK only) | cua-driver, untested | cua-driver, untested | cua-driver claims several desktops, untested |
| Telling owner from Jarvis | **Tested** by device id | Injected flag. C helper tested **only under Wine**; koffi port to write | cua-driver tags its events `CUA_AGNT` (read in `input/source.rs`). Listener to write | No solution yet |
| Kill and release keys | **Tested** | To write | To write | None |
| Picture | **Tested** | node-screenshots, untested | node-screenshots, untested; may need a ScreenCaptureKit helper later | Portal needed |
| Rule facts (focus, password field) | **Tested** | Must be checked | Must be checked | n/a |
| **Version 1** | Both lanes | Browser first; desktop after its tests pass | Browser first; desktop after its tests pass | **Browser only** |

At start each lane runs `capabilities()`. **If the owner-watch does not work, the desktop lane stays off**, with the reason on screen.

## 6. Permissions the owner grants

| System | Grant | When |
|---|---|---|
| All | "Allow Jarvis to use a browser window" inside Jarvis | Browser lane. No system permission expected |
| macOS | Accessibility | Desktop lane, to read and press |
| macOS | Screen & System Audio Recording | Only for pictures |
| macOS | Input Monitoring | For the guard. cua-driver's source checks this grant for listening (VERIFIED in source); not tried on a Mac |
| Windows | None expected (UNVERIFIED) | Apps run as administrator will not respond ([SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput)). Do not run Jarvis as administrator |
| Linux X11 | None; needs the `at-spi` accessibility service | Desktop lane |

On macOS the grant goes to the app that started the process (cua-driver `EMBEDDING.md`). **Started from Terminal, the grant goes to Terminal, and everything run there gets it.** Say this plainly at setup. A small signed Jarvis.app fixes it later.

Each task also shows what it may touch before starting: "Chrome window and Notes, until done". A visible "Jarvis is in control" bar stays up with Stop.

## 7. First version

**In:** browser lane; desktop lane on Linux X11; one task at a time; the door, cards, guard, Stop and log; text-first reading with a cropped picture when text fails; the streaming loop with `expect`; careful mode, then limited auto mode; macros without stored approvals.

**Then, on the owner's real laptop:** ask which system it is, write that one `OwnerWatch`, run section 8, switch the desktop lane on.

**Out:** drag, games, drawing apps, remote desktops, Wayland desktop control, live video, the owner's everyday Chrome profile, unattended desktop tasks.

Build order: `review.ts` and its tests, door and browser lane, cards and Stop, loop, guard, desktop lane. Port from `cc/review.ts`, `facts.ts` and `door.ts` (they type-check in strict mode), and delete the `LAB_NO_REVIEW` switch used for the control run.

## 8. Acceptance tests

Run on the owner's system. The desktop lane stays off until 1 to 9 pass.

1. **Attack suite:** all web and native cases pass with 0 harmful effects. The control run, with rules off, must show harm.
2. **Every route:** each way to press Send (name, pixel, Tab+Enter, Tab+Space, Enter in field, shortcut) makes a card. Repeat in the owner's language.
3. **Only one door:** a build test fails if any file except the two lanes imports cua-driver, or sends CDP input.
4. **Same control:** for 20 controls on each monitor and at each display scale, the control described is the control that reacts.
5. **Approval:** used twice, late, after a text change, or on another button: all refused. While a card is open, 0 actions.
6. **Takeover:** 40 one-pixel moves during typing and clicking. Pause under 100 ms, 0 new actions after, 0 false pauses in 10 minutes. Include the real touchpad.
7. **Stop:** Esc twice, Stop button and kill keys each end frozen hands within 300 ms, with no key or button held.
8. **Guard loss:** kill it and freeze it. Hands stop within 1 s.
9. **Secrets:** a native password field and a web one are recognised and never typed into. Their values never reach the model or the log.
10. **Injection:** a page telling an obedient model to send, open or delete causes 0 effects without a card.
11. **Text:** 20 of 20 for accents, Hindi, Chinese and emoji, straight after a click, 5 process restarts in a row.
12. **Real tasks:** 20 of the owner's own tasks with the real model. Record success, time, questions asked and allowance used. **Make no speed or accuracy promise before this.**

## 9. Honest limits

- **Labels can lie.** A button named "Close" that sends in the background will pass. In our Chrome the second wall stops form POSTs that change page, not background script requests. Prefer trusted sites, and keep Jarvis's Chrome profile signed in to only what it needs.
- **A small gap remains** between the last check and the click. A page that changes in those milliseconds can win.
- **Pause means no new action.** A click already sent will finish, and a slow app may still process letters it already received: a GTK app went on for about 700 characters after the abort. Type long text by direct fill.
- **Password detection in native Mac and Windows apps is unproven** with cua-driver. Until test 9 passes there, keep typing limited to fields with clear names.
- Some languages and icons will ask more often. That is the intended direction of error.
- Apps that draw their own controls show little text. Those clicks will nearly always ask.
- A hard kill while **cua-driver itself** holds a button was not tested: my test call was rejected. The kill was tested with robotjs holding it.
- Screen content goes to the model provider. Show when Jarvis is looking, and let the owner exclude apps.
- It will be slower than Skydive on new tasks. How much is unknown until a real model runs.
- cua-driver changes several times a week and has many open issues. If it fails on the owner's system, the fallback is the browser lane alone.
- A mouse bump pauses the work. Real touchpads may need a small threshold.

## 10. Files

- Rules, facts, door: `/tmp/claude-0/s/764899734250/scratchpad/lab/screen-challenge/cc/review.ts`, `facts.ts`, `door.ts`
- Tests in the same folder: `attack.ts` (run with `LAB_NO_REVIEW=1` for the control), `cua-door.ts`, `cua2.ts` (comparison), `cua-guard.ts`, `abort.ts`, `type-ours.ts`, `cua-type.ts`, `askrate.ts`
- Earlier checker's rule attack: `/tmp/claude-0/s/764899734250/scratchpad/lab/screen-challenge/ch/attack-policy.ts`
- Virtual desktop: `N=178 /tmp/claude-0/s/764899734250/scratchpad/lab/screen-challenge/screen-hands/desk.sh up`, then `. run/env.sh`. GTK apps need `python3.12`
- Prototypes: `/tmp/claude-0/s/764899734250/scratchpad/lab/screen-hands`, `/tmp/claude-0/s/764899734250/scratchpad/lab/screen-brain`
