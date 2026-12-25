---
about: Before calling anything done; building and shipping
---

# Verification

A screenshot proves layout, not behaviour. Verify the claim you are making.

| Claim | Evidence | False positive to avoid |
|---|---|---|
| "It looks right" | Stills at desktop (1440×900) and phone (390×844), including a mid-animation frame | Only the opening frame was checked |
| "The interaction works" | A real pointer drag or click through the normal entry point; the final state and the interruption path | The animation plays but the value, URL or form never changes |
| "Scroll scene works" | Frames at several progress points, then scroll back and compare the first frame | Only scrolled forward once |
| "Accessible" | Keyboard path, focus order, labels, contrast, reduced-motion run | Semantic markup inspected, but nobody pressed Tab |
| "Fast" | Trace on representative hardware with real content | A desktop recording of a phone-sized viewport |

## [Jarvis] The check of the workshop (in place of the script walk.py)

`build_project` and `change_project` open the finished page in a hidden browser without internet. Without being asked they
report script errors, missing files, an empty page and sideways overflow at 390 pixels, run the clicks and typing that the
plan promised, and look at one picture at 1280 pixels. What was found stands in `project_status`.

What it does not do, and what you therefore look at or name as untried:

- Real dragging, scrolling back and forth, frames in the middle of a motion: `open_project`, then `screen_do` for the
  gesture and `screen_look` with a picture before, during and after it.
- Reduced motion: read the code for `prefers-reduced-motion`; only a run with the setting of Windows switched on proves it.
- A project that needs its own server: start it with `run_command`. The owner sees the command and allows it.

Look at the pictures. Then fix what they show with `change_project` and look again.

## Known environment traps

- An embedded preview pane that is hidden or minimised throttles or stops `requestAnimationFrame`.
  Motion will look frozen or slow there. Bring the window to the front before you look ([Jarvis] changed: the original names its walker script).
- `localStorage` gates (age checks, cookie banners) block every screenshot in a fresh browser profile.
  Click through the gate first ([Jarvis] changed: the original has its walker script do it).
- Cached ES modules can make an old error look current. Check the current source in the page
  (`fn.toString()`) before chasing a stale log line.
- Headless `--screenshot` with URL anchors is unreliable for scrolled content. Scroll programmatically.
- Under Lenis or pinned scenes, plain `window.scrollTo` often does nothing. Jump through the site's own navigation
  (`[data-goto]` links that call `lenis.scrollTo`).
- Controls hidden on phones by design (a nav chip moved to the footer) will time out a desktop-written script.
  Script against what is visible at each viewport.

## WebGL worlds in headless browsers

- Headless Chrome renders WebGL in software (SwiftShader): slow, a few frames per second for heavy scenes. Offer a
  low-power option (`?lite`, fewer instances) and use it for verification; poll a DOM condition rather than fixed sleeps.
- `gsap.ticker.lagSmoothing(0)` lets timelines advance by real time at a low frame rate.
- Never `await img.decode()` on `loading="lazy"` images inside hidden containers: it never resolves and hangs the
  intro. Decode only the hero asset.
- A capture that is all black or all loader is a bug to fix, not a screenshot to ship.

## Ship

- Build with `vite build --base ./`. Convert absolute `"/img/..."` strings in JS, HTML and CSS to relative paths;
  set CSS background images from JS if a bundler can't rewrite them.
- **Trailing-slash trap:** a built site served at `/<slug>` (no slash) resolves `./assets/x.js` to `/assets/x.js` and
  every asset 404s. Link to `/<slug>/` or `/<slug>/index.html`, or redirect. Some hosts and frameworks strip trailing
  slashes by default.
- Before sharing a link, load it and confirm a script and a stylesheet return 200, not just the HTML.
- Record bundled libraries, fonts and generated art in `LICENSES.md`.

## What emulation can't tell you

Touch feel on a real phone, frame rate on low-end hardware, and what a screen reader actually announces.
Say which of these you did and didn't test in the handoff.
