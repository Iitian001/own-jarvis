# Fastest Windows screen control: the design to build
24 Dec 2026. Joins `win-hands.md`, `fast-brain.md`, `screen-control.md` and `challenge.md`. Where they disagree, this file decides for screen control.

**Labels.** MEASURED = I ran it today. SIMULATED = our code really ran, but the model was a fake replaying published delays. ESTIMATE = my judgement. UNVERIFIED = nobody has checked it.
**Nothing here has run on real Windows with a real model.** Helper numbers come from Wine on a shared 4-core Linux machine.

## 1. The answer
1. **One small Windows helper** (`jarvis-hands.exe`) stays running. No program starts per action.
2. **Do not ask the model when a rule can do it.** Order: stop, rule, direct link, learned macro, one whole-task plan, and only then look-and-decide page by page.
3. **After that, app and page loading is the biggest cost**, not our code. So the next gain is keeping the owner's few favourite sites already open in Jarvis's own Chrome.
4. **Ask before it is needed.** The question is on screen while the page loads.
5. **Safety stays**, but both prototypes had holes. I fixed the ones in section 3. Copy my fixed versions, not the originals.

**Say to the owner:** simple known commands should feel immediate once the words are understood. New tasks take seconds. We cannot promise to match Skydive on unfamiliar screens.

## 2. What I re-ran
| Claim | Result |
|---|---|
| Helper self-test: 33 passed, 3 skipped | **Holds.** Same counts. Message there and back 0.13 ms, list in memory 0.16 ms, owner pause 0.4 ms, whole picture 24 ms |
| Router: 45 commands, 36 without a model, median 6.0 ms | **Reproduced, but the number misleads.** It is mostly fixed waits written into the pretend desktop (5 ms for any address, 4.2 ms for any window). With those waits at zero, our own code takes **0.17 ms** median, 1.75 ms p95. Neither says how fast an app opens |
| Whole plan 1.39 s; page by page 2.3 s, worst 8.1 s | Reproduced. SIMULATED |
| Macros about 30 ms | Reproduced for the 5 learned commands. Page loading is excluded |
| "63% then 72% on new phrasings" | 72% reproduced. The first set now scores 95%, so the rules have since been fitted to it. On **51 new phrasings I wrote: 57%**, 0 wrong actions, 10 of 10 model tasks passed on. Plan for 55-70%, not 80% |
| Thinking at the first silence saves 0.5 s | **Overstated.** The test handed over the words with no recognition time. Our voice kit transcribes only at a pause (0.18 s for a short clip). Expect about 0.3 s (ESTIMATE) |
| Early question: 10.3 s to 6.3 s | Reproduced, with ASSUMED page and reply times. It also missed that **reaching for the mouse to press Allow pauses the hands**. Section 6 solves this |
| Luna's first answer 1.09 s | VERIFIED on [Artificial Analysis](https://artificialanalysis.ai/models/gpt-6-luna-non-reasoning), measured on OpenAI's API, not on a ChatGPT plan from India |
| Fast tier, WebSocket | Do not rely on either. `challenge.md` found a documented refusal for service-tier changes on the plan route, and all examples use HTTP. Start with a kept-open HTTP connection |

## 3. Safety holes I found, and fixes that ran
**Router (`fast-brain`).** 15 of my 16 checks showed a hole. After the fixes all 16 hold, and the original 23 tests still pass.

| Hole | Fix |
|---|---|
| **A stopped task came back to life** when the owner gave the next command. It typed again with no question; with an old card answered, it sent a mail | Every task has a number. Stop or a newer command ends that number for good |
| Two tasks used the hands at once; one key press went to the wrong app | Only volume, media and timers run beside a task. Anything else replaces it |
| The final button was pressed although the site had changed | The site is part of the approval and is checked again |
| `\\server\file.pdf` opened without asking. Windows may send the login hash to that server (UNVERIFIED) | Only plain paths on this computer |
| A hostile page called its Pay button a "textbox" and it was pressed | Claimed web roles count only on the known-site list |
| "please stop", "ok stop", "hey jarvis stop", "arre ruko" were ignored | Polite words before a stop word are allowed |
| "volume up" ran early, then again when the sentence ended | Only mute and unmute may run early |
| The model could switch Bluetooth off, which can cut off mouse and keyboard | Only the owner's own words may |

**Helper (`win-hands`).** Four holes were shown by running it, the fifth by reading. After the fixes all 12 checks hold in Wine, and the full self-test still gives 33 passed, 0 failed, 3 skipped.

| Hole | Fix |
|---|---|
| **Owner's mouse did not pause between two messages**, only during one | Pauses for the whole task. Noticed in 0.3 to 1.2 ms |
| With a small movement allowance, 60 px of slow movement went unnoticed | Movement adds up from where it began. A single 3 px bump can be ignored |
| **One yes worked twice** | One-use tickets, 120 s, cancelled by stop or a new task |
| **A yes for "pay Priya 100" still worked after the form said "pay Mallory 90000"** | A yes covers everything filled in on that window, read again just before the press |
| A finished task could send more steps (read, not run) | Task numbers, in the helper too |

**Found by reading, not yet fixed**
- `click` runs without a question on anything called a tab or text field, including inside web pages. Read the UI Automation framework name and ask for web content.
- Everything in the Start menu opens without asking, uninstallers included. Without a question: only the app the owner named, with an exact match.
- Any `https` address opens without asking in the helper. Node must ask when the model made the address and it has a query or long path.
- Automating Office (`com`) still uses the old reusable approval. Give it tickets.
- The router's trusted buttons use invented ids such as `compose`. Real sites differ, so **its low question count is not proven**.

**Cost of the fix:** each approved press re-reads the window once. In Wine a button press by name went from about 0.09 s to 0.94 s because of it; Windows is unknown (test 8). It only affects steps where the owner was already asked.

## 4. How it fits together
```
talk key or typing -> helper starts reading the front window -> words -> Router
   rule / direct link / macro (0 calls) ---------+
   one streamed plan (1 call) -------------------+-> Job (one number, one owner of the hands)
   look and decide (several calls, last choice) -+        |
                                      dry run: collect all questions, one card
                                                          |
                                                        Door (rules decide, default is ask)
                          Jarvis's Chrome (browser debugging) | jarvis-hands.exe (all other apps) | direct routes
```
- **Main hands: our helper.** `cua-driver` is the fallback only: it has no owner takeover, and it was slower on Linux. This replaces decision 2 in `screen-control.md`.
- **Two browsers.** "Open YouTube" uses the owner's normal browser. If Jarvis must read, fill or finish a page, it uses its own Chrome window. The owner signs in there once per site.
- **Two safety layers.** The Door in Node knows sites, recipients and the owner's words. The helper enforces its own minimum. Either can say no.

## 5. Speed ideas, in order of value
| # | Idea | Evidence |
|---|---|---|
| 1 | Rules and direct links, no model | SIMULATED: removes about 1.2 s |
| 2 | **Warm tabs**: chosen sites (mail compose, WhatsApp, YouTube) already loaded in Jarvis's Chrome. Owner opts in, 3 tabs at most, off on battery | ESTIMATE: saves 1-4 s, the largest gain left. Not built |
| 3 | One plan in short lines, run while it arrives | SIMULATED: a 10-step task went from 7.5 to 3.2 s |
| 4 | Early question, answered by a key | SIMULATED: 2-4 s per message |
| 5 | Macros after a fully checked run | SIMULATED: removes the model call |
| 6 | Read the window while the owner is still speaking | Built; gain on Windows unknown |
| 7 | Start thinking at first silence | ESTIMATE: 0.3 s |
| 8 | Fill fields directly instead of typing | Could not run in Wine |
| 9 | Notice failure fast: page still, target absent for 0.3 s, then repair | SIMULATED: 4.1 to 2.9 s |

**Not worth it:** racing two models every time, a 0.6B local router (1-4 right of 20, MEASURED by the earlier track), continuous video to the model, a different helper language.

## 6. Approvals that cost little time
1. The helper checks the whole plan without touching anything and returns every question at once. One card, each line with its own yes or no.
2. The card shows app or site, button, recipient and full text. **Code writes it, never the model.**
3. **Early yes** is allowed only when we can say in advance exactly what will be filled in. If the final form differs, it asks again.
4. **Answer with a key** (suggest Ctrl+Alt+Y / Ctrl+Alt+N), so the mouse stays still. The helper must see a real key press, not a simulated one. Pressing Allow with the mouse also works: that click answers the card and resumes the task. To build.
5. While a card is open, harmless steps may continue. No action may target Jarvis's own window.
6. **A spoken yes never approves** sending, paying or deleting: a video could say it.
7. If a field cannot be read, the card shows a picture, and the yes ends as soon as Jarvis does anything else.
8. "Always allow here" exists for unknown buttons only. Never for send, pay, delete, passwords or system changes.
9. Enter, Space and pixel clicks follow the same rules as pressing a button by name.
10. Auto mode stays off for screen control until it is limited to named apps and `challenge.md` fixes 1-4 are in.

**After the owner touches the mouse:** pause at once. If it was only a small move with no click or key, and the same window is still in front after 1 s, continue. Otherwise wait for "continue". (My proposal; test it with a real touchpad.)

## 7. Time budget
| Stage | Target | What we know |
|---|---|---|
| End of speech noticed | 420 ms | Current voice kit setting |
| Words recognised | under 200 ms | 180 ms for a 3.7 s clip, MEASURED by the voice track on a server CPU, English only |
| Rule decides | under 2 ms | 0.05 ms median, 9.6 ms slowest |
| Node to helper and back | under 1 ms | 0.13 ms, Wine |
| Front window already read | 0 ms wait | Reading it fresh: target under 100 ms on Windows, **UNKNOWN** |
| Press, fill or click | under 30 ms | UNKNOWN on Windows |
| Bring a window forward | under 150 ms | 65 ms, Wine |
| First line from the model | under 1.5 s | 1.1 s published + line itself; owner's connection unknown |
| Notice that the app reacted | under 100 ms | Built; events untested on Windows |
| Owner input to pause | under 20 ms | 0.3-1.2 ms, Wine, simulated owner |
| App or page loads | not ours | Often the largest part |

## 8. Expected end-to-end times
"Typed" starts at Enter. **Voice adds about 0.6 s.** The owner's thinking time on a card is excluded. "Our part" excludes loading.

| Kind of command | Our part | Total on the laptop, typed (all ESTIMATE) |
|---|---|---|
| Volume, mute, next song | about 1 ms (MEASURED, pretend desktop) | under 0.1 s |
| Switch to an open app | about 65 ms (MEASURED, Wine) | 0.1-0.3 s |
| Open an app | about 1 ms before Windows takes over | 0.3-5 s, depends on the app |
| Search, map, settings page | about 1 ms | 0.5-3 s |
| Message or mail in the owner's words, until ready to send | about 30 ms (pretend desktop) | card at once; draft 0.3-1 s with a warm tab, 2-6 s without |
| New task, one plan | 1.4 s median, 1.7 s worst (SIMULATED) | 3-10 s |
| Same task again as a macro | 30-60 ms (SIMULATED) | 0.5-6 s, all loading |
| Unfamiliar screen, step by step, 10 steps | 7.5 s (SIMULATED) | 8-25 s |
| Screen without readable controls | not tested | 2-5 s per look |

Speech in Hindi or Hinglish needs another recogniser; the rules handle it only as text.

## 9. Honest comparison with OpenAI Skydive
[OpenAI says](https://openai.com/index/meet-skydive/) Skydive responds 17x faster than its older computer use, 26x on the Fastest tier, and takes about 2 minutes instead of 11 per OSWorld 2.1 task. These are OpenAI's own figures. I found no published reaction time in seconds, and **nobody here has run it**.

| | Jarvis | Skydive |
|---|---|---|
| Known commands, direct links, repeats | **We should win**: no model, no allowance used. Not raced yet | Shows the screen to a model |
| Unfamiliar screens, long tasks | **We lose.** Seconds per look | **Wins**: live video straight into the model |
| Drawing, games, moving content | Out of scope | Better suited |
| Access | Works from Plus through official sign-in | [Pro or Business Premium](https://learn.chatgpt.com/docs/features/skydive.md) |
| Allowance | Rules and macros use none; one plan uses one Luna call | About 5 hours a week on Pro 100, if used for nothing else |
| Privacy | Text of the front window when a model is needed; pictures only when text fails | Live video of the whole desktop during use |
| Approval | Yes tied to exact text, asked early | Pauses for review before sending or deleting |
| Waiting for apps and pages | Same limit; warm tabs may help | Same limit, OpenAI says so |
| Installing | Our unsigned helper may be blocked | Built into OpenAI's Windows app |

Do not advertise "faster than Skydive". After test 12 we may say it for the kinds of command where it is true.

## 10. Interfaces
Type-checked against `contracts.ts` in strict mode: `/tmp/claude-0/s/764899734250/scratchpad/lab/speed-verify/spec/speed.ts`. **These change `contracts.ts`:** `HandsApproval`/`approved` is replaced by `ticket`, and `task` and `do` carry a number. `Door`, `LaneDriver` and `ScreenService` stay.
```ts
/** Changes to the helper messages in contracts.ts. `approved` (HandsApproval) goes away. */
export interface HandsGuard {
  ticket?: string;                    // one use, 120 s, dies on stop or new task
  expect?: Record<string, string>;    // field name -> exact full text that must be on screen when the button is pressed
  app?: string; win?: string;         // needed to ask early for a button that is not on screen yet
}
export type HandsStep2 = { do: 'click' | 'press' | 'set' | 'type' | 'key' | 'wait' | 'open' | 'front' | 'wheel'; text?: string; keys?: string; target?: string; ms?: number } & HandsQuery & HandsGuard;
export type HandsRequest2 = { id: number } & (
  | { op: 'task'; on: true; task: number }                                   // number must rise; a stopped number never works again
  | { op: 'task'; on: false }
  | { op: 'do'; task: number; steps: HandsStep2[]; dry?: boolean; observe?: number });
export interface NeedsApproval {
  err: 'needs_approval'; ticket: string; early: boolean;
  blind: boolean;                     // a field could not be read: show a picture on the card, never ask early
  target: { act: string; name: string; role: string; app: string; win: string; what: string };
  form: Record<string, string>;       // what the card must show; read by the helper, never by the model
}
/** To build: the yes is given by a real key press the helper sees itself. */
export type HandsAnswer = { op: 'arm'; tickets: string[]; via: 'owner-page' } | { ev: 'answer'; tickets: string[]; yes: boolean; via: 'hardware-key' };

export interface PlanLine { do: string; args: Record<string, string>; source: 'owner' | 'model' | 'macro' }
export interface Router { route(text: string, look: Look | null): { lane: TaskLane; lines: PlanLine[] } | { which: string[] } | null } // null = ask the model
export interface Recipe {
  id: string; build(a: Record<string, string>): string;                       // address
  origin: string;                                                             // checked again at the final button
  final?: { find: HandsQuery; kind: AskKind; expect(a: Record<string, string>): Record<string, string> };
}
export interface WarmPool {                                                    // Jarvis's own Chrome only
  keep(origins: string[], max: number): Promise<void>;                        // hidden tabs of sites the owner chose
  take(address: string): Promise<{ tab: string; wasWarm: boolean }>;
}
export interface Job {                                                         // one owner of the hands
  readonly no: number; readonly dead: boolean;                                // dead for good after stop or a newer command
  ahead(lines: PlanLine[]): Promise<NeedsApproval[]>;                         // dry run: every question, before anything moves
  run(line: PlanLine): Promise<StepOutcome>;
}
export interface Timing {                                                      // log every command; the only source for speed claims
  id: Id; said: string; lane: TaskLane | 'look'; system: 'windows' | 'test';
  speechEnd?: Ms; finalText?: Ms; firstModelLine?: Ms; firstAction?: Ms; appReacted?: Ms; cardShown?: Ms; ownerYes?: Ms; done?: Ms; modelCalls: number; tokensOut: number;
}
```

### Helper protocol
One JSON object per line over stdin and stdout. No port. Replies carry the same `id`. `ping`, `pause`, `stop` and `list` are answered at once, never queued.
```
> {"id":1,"op":"task","on":true,"task":7}
> {"id":2,"op":"watch","on":true}                       talk key pressed: start reading
> {"id":3,"op":"do","task":7,"dry":true,"steps":[{"do":"set","name":"To","role":"edit","text":"priya@..."},
     {"do":"press","name":"Send","role":"button","app":"outlook.exe","win":"Message","expect":{"To":"priya@...","Message":"..."}}]}
< {"id":3,"dry":[{"ok":true},{"err":"needs_approval","ticket":"9f..","early":true,"blind":false,"target":{..},"form":{..}}]}
> {"id":4,"op":"do","task":7,"observe":41,"steps":[{"do":"set",..},{"do":"press",..,"ticket":"9f.."}]}
< {"id":4,"ok":true,"done":2,"steps":[{"how":"value","ms":..},{"how":"invoke","ms":..}],"see":{"gen":44,"lines":["[6] button \"Send\" @424,296"]}}
< {"ev":"paused","why":"mouse"}                         sent without being asked
```
Errors that end a step: `needs_approval`, `ticket_unknown_or_spent`, `ticket_expired`, `changed`, `form_changed`, `form_unreadable_and_something_was_done_since`, `old_task`, `paused`, `stopped`, `covered`, `ambiguous`, `not_found`, `disabled`, `admin_window`, `locked_or_admin_prompt`. **Never retry blindly:** look again, then replan or ask.

`expect` must list every filled-in field on the final window. An extra Cc or a changed amount means a new question.

## 11. Order of work
1. **Laptop check, before more code.** Look at Smart App Control (Windows Security > App & browser control). If it is on, the unsigned helper will probably be blocked and signing comes first.
2. Run the self-test and attack test on GitHub's Windows machine, then on the laptop. Fix what fails.
3. Close the "not yet fixed" list in section 3.
4. Router, Job, stop and direct routes, typed input first. Turn on `Timing` from day one.
5. Jarvis's Chrome: 5 recipes tried on the real sites, with real button names.
6. Cards, then the approval key.
7. Real Luna: plan format, 45 commands, measure. Choose the model from results.
8. Voice in front of it. 9. Macros. 10. Warm tabs. 11. Step-by-step mode for the rest.

If the helper is blocked, ship steps 4-8 with the browser only: links, Chrome tasks and cards need no helper.

**State of the fixed helper:** 33 passed, 0 failed, 3 skipped in Wine; attack test all held. UI Automation press/fill and events, fast screen capture, high-DPI, several monitors, volume, media and the Start menu index have still never run anywhere.

## 12. Tests on the owner's laptop
Record middle and slowest-5% times, with app loading shown separately. Tests 1-7 must pass before Jarvis may control other apps.

1. **Self-test:** `node selftest.ts --all` in `wh2`. 0 failed. UI Automation press and fill must really be used, not the mouse fallback.
2. **Attack test:** `node attack.ts` prints "all held".
3. **Takeover:** 40 light touches on the real touchpad, half of them between steps. Pause under 100 ms, nothing done afterwards, no false pause in 10 minutes.
4. **Stop:** Esc twice, the button, and 20 spoken stops in the owner's languages. Then give a new command: the old task stays dead.
5. **Approval:** used twice, late, on another button, after changing one letter, after adding a Cc, after switching site: all refused.
6. **Default ask:** Send, Pay and Delete by name, pixel, Tab+Enter, Tab+Space and shortcut, in English and Hindi. A question every time.
7. **Passwords:** real app and web fields never typed into or logged.
8. **Reading speed:** Explorer, Settings, Word, Excel, Chrome, WhatsApp and one very long list. Target under 100 ms; if slower, read only the part that matters.
9. **Simple commands:** 50 in the owner's own words. At least 60% without a model, 0 wrong, helper call under 50 ms (not app start).
10. **New tasks:** 20 real tasks with real Luna, 5 runs each. Report success, first action, total, questions, allowance.
11. **Voice:** 30 commands with the owner's voice and room. Rule commands start within 0.9 s of the last word.
12. **Race Skydive**, if the owner has it: same 20 tasks, same laptop, on video. Publish losses too.
13. **Questions per task:** at most 1 for a task that sends something, 0 for one that does not. If higher, fix button recognition. Never loosen the rules.
14. **Displays:** 100%, 125%, 150% scaling and a second monitor: the control named is the control that reacts.

## 13. Limits
- A yes covers visible, readable fields. An attachment, hidden field or a "From" account shown as a button may not be noticed.
- A page can still change in the few milliseconds between the last check and the press.
- A button can lie about what it does.
- I tested the fixes against my own attacks and Wine only. Someone else should attack them again.
- The helper still trusts Node until the approval key is built.
- One plan written blind will sometimes be wrong. How often is unknown until test 10.

## 14. Files
In `/tmp/claude-0/s/764899734250/scratchpad/lab/speed-verify/`:
- `fb/src/`: fixed router. `fb/attack.ts` its attack test, `fb/fresh.ts` my 51 phrasings, `fb/patch.py` every change
- `helper/src/`: fixed helper. `patch.py` every change. `wh2/`: built programs, `client.ts`, `selftest.ts`, `attack.ts` (written to run on Windows too; not tried there)
- `fb0/own.ts`: router time with pretend-desktop waits removed
- `spec/speed.ts`: the interfaces
