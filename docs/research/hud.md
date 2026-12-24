# Track: hud. The interface

Status words: **VERIFIED** = I ran it here, or read it on the page cited. **UNVERIFIED** = not checked, or only seen in a search snippet. Film-article quotes were read through a page-summarising fetch tool, so re-check wording before quoting them publicly.

## 1. Decision in short

- **Original idea: one creature made of light threads, called the Filament Core.** 900 procedural threads change *shape* for each state. State is readable without colour, and it is not a set of blue rings.
- **Stage and desk.** The core lives on the left "stage". A solid, readable "desk" on the right holds conversation and every other view. No floating glass panels over text.
- **Four themes**: Halcyon (calm, gold and teal), Vigil (tactical, steel and mint), Crimson (Ultron autonomy; threads break into angular blocks), Daylight (ink on paper, for bright rooms).
- **Tech**: React 19 for the HUD; plain three.js `WebGLRenderer` with GLSL for the core, in one framework-free class. No React Three Fiber, no post-processing library, no WebGPU yet.
- A working prototype of the core, sound kit, audio analysis and a HUD shell with all views is in the lab folder. Copy it, do not restart.

## 2. What the films teach, and what we do about it

| Finding | Source | Status | Our response |
|---|---|---|---|
| JARVIS hologram had audio-reactive rings of data, evoking disk platters and tape reels, "a more modernist, man-made construction". Ultron was the opposite: "unfathomably complex", always moving and re-assembling, with visible cause and effect | https://mattebb.cargo.site/Avengers-Age-of-Ultron (effects lead, Animal Logic) | VERIFIED | Keep the principle (reacts to sound; two temperaments), not the look. No rings. We invert it: calm = flowing, autonomy = blocks that re-assemble |
| Animation was driven by audio signals, segments reacted to neighbours, no baked simulation | https://sidefx.com/community/the-avengers-age-of-ultron | VERIFIED | All geometry is procedural in the vertex shader |
| Mark 7 HUD had Diagnostic, Battle and Flight modes; one variant had over 1,000 elements; even micro-text related to the current story point | https://www.provideocoalition.com/marvels_the_avengers_taking_the_hud_to_new_heights/ | VERIFIED | Modes yes. Every element must have a real source. Not the density |
| Film designers say that much data in a real interface "would be extremely distracting" (Alan Torres) | https://www.pushing-pixels.org/2015/11/19/the-art-and-craft-of-screen-graphics-interview-with-alan-torres.html | VERIFIED | One line of telemetry, not a wall |
| A combat pilot was the main consultant: "how he'd want his HUD to function in a very specific situation" (Jayse Hansen) | https://thenextweb.com/news/jayse-hansen-on-creating-tools-the-avengers-use-to-fight-evil-touch-interfaces-and-project-glass | VERIFIED | Views are built around situations: asked something, waiting, needs you |
| Critique: text "too small, too multilayered"; small peripheral motion does not catch attention; "attention management is crisis management" | https://scifiinterfaces.com/category/marvel-cinematic-universe/iron-man/iron-man-2008/ | VERIFIED | An approval changes the whole core, the state line and the desk at once. Nothing important is a small blinking gauge |
| Voice fails under recall pressure; people must move between delegating and direct control | https://www.uxmatters.com/mt/archives/2013/02/the-user-experience-of-iron-man.php | VERIFIED | Every voice action also has a button and a palette command |
| Two AWN articles (Territory, Animal Logic) | awn.com | UNVERIFIED (blocked by a bot check) | Not relied on |

Web work looked at: LiveKit's Agents UI visualisers use a shader driven by agent state plus audio level (VERIFIED, https://docs.livekit.io/frontends/agents-ui/audio-visualizer/custom.md). `react-ai-voice-visualizer` offers 12 canvas visualisers with idle/listening/thinking/speaking states, MIT (VERIFIED, its README). Both confirm the state + level API. Neither has working-agents, needs-you or autonomy states, so we write our own.

## 3. The core: states

| State | Shape | Motion | Driven by (real only) |
|---|---|---|---|
| idle | Tilted magnetic field, slow breath | 0.1 rad/s | nothing |
| listening | Spiral opening toward you; light falls inward | rim petals follow 32 mic bands | mic `AnalyserNode` |
| thinking | Threads fold into a knot, light runs along it | fast inner flow | model request open, no text or tool yet |
| speaking | Flower facing you; petal length around it is the live spectrum, mirrored left/right | waves travel out | TTS output `AnalyserNode` |
| working | Parent body plus exactly one small body per running agent (max 8 drawn), joined by threads | body size and speed = activity | agent registry |
| alert | Nested diamond, straight lines, almost no motion | stillness is the signal | pending approval |
| offline | Dim, shrunken | almost none | WebSocket closed |

Priority when several are true: offline > alert > listening > speaking > working > thinking > idle. Morph takes 0.9 s; threads leave one at a time; a new state waits for the current morph to pass 55 %, so it never pops.

**Events** are one shell of light crossing the body: outward for something sent (tool call), inward for something arriving (result, memory). Kinds: accent, alt, attn. Never call `pulse()` without a real event.

API (`src/core.ts`): `new JarvisCore(canvas, {quality, theme, reducedMotion})`, `resize`, `place(x,y,r)` (docks the core anywhere without resizing the canvas), `setState`, `setTheme`, `setAudio(bands32, level)`, `setAgents([{id, activity}])`, `pulse(strength, dir, kind)`, `agentScreen(id)` for HTML labels, `start/stop/dispose`. All behaviour numbers are in one table, `LOOKS`.

### Iterations (screenshots looked at each time)
1. v1: worked, but burnt out to white; voice lumpy; agents looked like hands; dotted lines (varyings were interpolated, fixed with `flat`).
2. v2: silk shading, readable threads; colour washed out, voice ugly.
3. v3: gold and teal separated; highlights became flat; voice was a dust ball.
4. v4: light returned; voice rebuilt as a flower but lopsided.
5. v5: voice symmetric; Crimson first seen, its angular blocks were the best surprise; too pink.
6. v6: Crimson red, Daylight added; gold leaned peach.
7. v7/final: gold fixed; listening calmed after the flash test.

## 4. Layout

**Desktop (from 760 px)**: header 56 px (name, state in words, autonomy limits when active, 7 text tabs, palette). Stage = remaining width. Desk = `min(620px, 42vw)`, solid surface. Composer always at the bottom of the desk. Telemetry line at the bottom of the stage. While speaking or listening the core rises and the current sentence shows as a large caption beneath it.

**Phone**: header 52, stage 250 px on Talk, 150 px elsewhere and during an approval, desk, composer, bottom bar with Talk, Swarm, Briefing, Activity, More (opens the palette). Telemetry and captions are hidden; the transcript already shows the words.

**Views** (all built with fixture data):
- **Talk**: text at 15 px, max 62 characters wide. Your words are quieter with a bar; Jarvis is plain text. Tool calls are single lines under the answer: name, target, time. Click to expand (to build).
- **Swarm**: labels on the bodies in the stage; the desk lists every agent with step, time, Stop, and Stop all. The list is the accessible version and shows agents beyond 8.
- **Approval**: title as a question, effect in plain words, the **complete** command (wraps, never cut off), why it was asked, then Approve once / Do not delete / Edit. No countdown, no default Enter on Approve. Focus goes to the panel, not to the Approve button.
- **Telemetry**: processor, memory, disk, network from the server. If a value is unavailable, omit it. No invented numbers, no decorative counters.
- **Briefing, Missions, Memory** (each line has its source, Edit, Forget), **Activity** (every tool call, newest first), **Settings** (accounts, provider list with reachable or not, add by name + base URL + key, Test and save).
- **Command palette** (Ctrl/Cmd+K, `cmdk`): do now, go to, mode.
- **Boot**: about 1.6 s of steps; each line appears only when that check really passed; any key or click skips. Show once per server start, otherwise fade in.

**Autonomy (Crimson)**: entering must show the limits and an end time first. The header keeps "Autonomy on. 3 limits, ends 18:00" visible, and dangerous actions still ask. Its attention colour is yellow, because red is already the theme.

## 5. Tokens

Source of truth: `src/tokens.css` (UI) and `src/themes.ts` (core).

| Theme | bg | surface | text | accent | attention |
|---|---|---|---|---|---|
| Halcyon | #060b0d | #0b1315 | #eef1ec | #f0a945 | #ff7154 |
| Vigil | #07080b | #0d1015 | #f0f4f8 | #59e0a7 | #ff9a3d |
| Crimson | #080304 | #110708 | #fbeeea | #ff5a50 | #ffd23f |
| Daylight | #ecebe4 | #f7f6f1 | #10211f | #1f5a60 | #b52a12 |

- **Type**: Mona Sans variable (width axis used for titles) and Martian Mono for numbers, commands and paths only. Both on Fontsource; Mona Sans is OFL-1.1 (VERIFIED via npm), as is Martian Mono (VERIFIED). Sizes 12, 13, 15, 18, 24, 34. No all-caps labels.
- **Spacing** 4, 8, 12, 16, 24, 32, 48, 72. **Radius** 4 and 10.
- **Motion** 120 ms hover, 220 ms controls, 420 ms panels, 900 ms core morph; curve `cubic-bezier(.2,.8,.2,1)`. Only the core moves on its own.

## 6. Sound (`src/sound.ts`)

Twelve cues, all synthesised: boot, listen, release, send, tick, spawn, done, attention, approve, deny, error, autonomy. Three voices: struck glass (FM), air (filtered noise), body (falling sine), plus a generated reverb. One scale per theme. Listen rises and release falls, so they are clear without looking. Attention is the only dissonant cue, and it plays twice, not in a loop. Ticks are limited to one per 90 ms. Default volume 50 %, separate mute, duck cues while Jarvis is speaking (to build). Audio must start from a user click, because browsers block it otherwise.

## 7. Test results (all run here, software GL)

| Check | Result |
|---|---|
| Every state in every theme is not blank | 24 of 24 VERIFIED |
| Microphone path: speech wav through Chromium's fake mic, getUserMedia, AudioTap, core | level 0.000 in silence, 0.983 in speech VERIFIED |
| Speaking path: core level against the loudness of the real audio | correlation 0.89, about 2 samples (~50 ms) behind VERIFIED |
| Sounds | all 12 non-silent, no clipping (peaks 0.01 to 0.27). Nobody has listened to them: UNVERIFIED by ear |
| Contrast | 48 token pairs pass 4.5:1 (3:1 for borders) VERIFIED, `contrast.mjs` |
| Reduced motion | pixel change over 100 ms falls from 4.73 to 1.10 VERIFIED |
| No WebGL | no errors, approval and lists still work VERIFIED |
| Keyboard | skip boot, Tab to Approve, Enter, Ctrl+K to change mode VERIFIED |
| Type check | clean with `strict`, TypeScript 7.1.2 VERIFIED |
| Cost | 13 draw calls, 288,011 triangles, 0.02 ms script per frame at high quality VERIFIED |
| Download | JS 143 kB (core and three.js) + 97 kB (HUD) gzip; Latin fonts 137 kB VERIFIED |
| Frames per second on a real GPU | **UNVERIFIED**: this machine has none |

**Flash safety.** WCAG 2.3.1 allows at most three flashes a second unless the flashing area is small: under 25 % of any 10-degree field (VERIFIED, https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). My first detector reported 0 % for everything, *including a deliberate 5 Hz strobe*, so it was broken and those numbers were thrown out. The corrected one flags the strobe. It then showed listening flickering over 35 to 42 % of the frame at fine pixel level, so I slowed that state. After the change, blocks changing together cover at most 4.2 % of the frame (strobe control: 23.8 %). Fine-pixel flicker is still up to 33 % (Daylight, listening). This is a spot check at small size, does not test the separate red-flash rule, and is **not a certification**. Re-run `flash.mjs` after any change to motion.

## 8. Accessibility rules

- State is always in words in the header (`role="status"`). The canvas is `aria-hidden`.
- `prefers-reduced-motion`: time runs at 12 %, no morph, about 11 fps, softer pulses. Also offer it as a setting.
- `prefers-contrast: more` strengthens lines and secondary text. `forced-colors` hides the core.
- Captions for all speech. 44 px targets on phone.
- To fix: the approval uses `role="alertdialog"` but is not modal. Either trap focus or use a labelled region plus a live announcement.

## 9. Performance budget

60 fps while active, 30 fps in idle/alert, 11 fps in reduced motion, zero in a hidden tab. High: 900 threads x 160 segments, max pixel ratio 2; medium 520 x 120, 1.5; low 260 x 88, 1. It steps down by itself after sustained slow frames. JS under 260 kB gzip. **First job on the owner's laptop: measure fps, GPU use and fan noise in idle.** If idle is heavy, start at medium.

## 10. Why not the alternatives

- **WebGPU renderer**: sources disagree on readiness, and one forum benchmark reports it slower than WebGL in some scenes (both UNVERIFIED, search snippets). We have two materials and five passes, so there is nothing to gain yet.
- **React Three Fiber**: the scene is one object; a class plus a `ref` is smaller and testable without React.
- Versions checked on npm today: three 0.188.0, react 19.3.1, vite 8.4.5, typescript 7.1.2, cmdk 1.1.1, @phosphor-icons/react 2.1.10 (VERIFIED).

## 11. What the prototype does not do yet

- Conversation, agents, missions, memory, providers and approval are **fixtures** (`src/fixtures.ts`). Only telemetry is real. Boot lines are fixtures too, and must be bound to real checks.
- `AudioTap` is proven in `lab-audio.html` but **not connected to the mic button in the HUD shell**. "Hold Space to talk" is placeholder text without a handler.
- Buttons such as Stop, Edit, Forget, Test and save, New mission have no action.
- Not tested in Safari or Firefox, on a phone, or with a screen reader.

## 12. Files

Root: `/tmp/claude-0/s/764899734250/scratchpad/lab/hud/core`
- Core: `src/core.ts`, `src/shaders.ts`, `src/themes.ts`. Audio: `src/audio.ts`, `src/sound.ts`
- HUD: `src/main.tsx`, `src/hud.css`, `src/tokens.css`, `src/fixtures.ts`, `index.html`; real telemetry endpoint in `vite.config.ts`
- Run: `cd` there, `npx vite --port 5199`. HUD at `/`, core alone at `/core.html?state=thinking&theme=crimson&live=1`
- Tests: `verify.mjs`, `verify-audio.mjs`, `flash.mjs`, `contrast.mjs`, results in `test/`. Flash numbers are in `test/flash.json` only; the broken detector was removed
- Screenshots: `shots/final/core-all-themes.png`, `shots/final/core-<theme>/<state>.png`, `shots/final/hud/*.png` (12 desktop, 4 phone, and `sheet-desktop.png`), `shots/verify/morph-strip.png`, `shots/verify/pulse-strip.png`, `test/cues.wav`; history in `shots/v1` to `shots/v7-halcyon`
