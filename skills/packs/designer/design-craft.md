---
name: design-craft
title: Design craft
description: Design, build, review or fix pages, sites, screens, components, motion and design systems that look award-worthy and work properly. The main design guide: one world, a signature interaction, then every state and a real check.
gives: A page or design with one clear idea and every state done, or a critique with the reasons, and an honest list of what was and was not tried.
words: build website, make website, create website, design website, website for my, new website, build web page, make web page, design web page, landing page, design home page, portfolio page, portfolio website, page design, app design, design system, design component, redesign, ui design, ux design, dashboard design, scroll animation, page animation, make it look better, looks boring, looks basic, website banao, design accha karo, page sundar banao, website bana do, website bana de, homepage looks ugly, website looks ugly, page looks ugly, site looks ugly, website chahiye
example: Use design craft to build a website for my ceramics studio
agents: build, change
tools: use_skill, build_project, change_project, look_at_project, open_project, project_status, web_search, read_page, open_url, screen_look, screen_do, run_command
source: design-craft | skills/design-craft/SKILL.md, skills/design-craft/references
licence: MIT
changed: Added the section "In Jarvis" and the lines marked [Jarvis]. The script walk.py is replaced by Jarvis's own browser and the check of the workshop. All other text is the original.
---

# Design craft

Two layers, always both:
- **Art direction** decides what makes the work worth looking at: a world, a signature interaction, type and
  imagery with character.
- **Craft** decides whether it works: every state, accessibility, honest copy, motion that can be interrupted,
  verified in a real browser.

Brand, showcase and launch work leads with art direction. Product UI leads with craft. `references/` holds depth;
read a file when its trigger in the table at the end applies.

**Scope:** a new site, page or redesign runs steps 1-8. A small change (one component, a bug, a tweak) skips
step 2 and runs only the steps it touches, then step 8 on what changed.

## In Jarvis

Lines that begin with **[Jarvis]** were added or changed; everything else is the original text.
`references/<name>.md` is the part `<name>` of this skill: load it with `use_skill` (name "design-craft", part "<name>") when its row in the last table applies, one at a time.

- **A new page, site or game:** agree on the world in chat first (step 2), then give `build_project` the whole brief in one request: the owner's words, the chosen world, the visitor's role, the signature interaction, the arc, type, palette, real content, states. Changes later go through `change_project`.
- **The workshop's own rules win there:** plain HTML, CSS and JavaScript that open from a folder. No packages, no build step, nothing from the internet, so no Vite, GSAP, Lenis, three.js or web fonts. Make the signature with CSS, SVG, canvas, raw WebGL or WebAudio, and type character with installed fonts, scale and drawn lettering.
- **A project the owner already has:** `look_at_project` first, then `change_project`, which shows him every changed line. Use Vite, GSAP and the like only when the project has them already, or when he agrees to install them; installing is a `run_command`, and he sees and allows each one.
- **Looking at real pages** (research, checking): `web_search` and `read_page` for text, `open_url` and `screen_look` with a picture for what it looks like. A page's text tells nothing about its looks: say so when you could not see it.
- **Questions:** one at a time, and only those that change the design.

## The one rule

**One world, not a stack of effects.** Pick a metaphor the visitor steps into. Every animation, sound and
transition happens *inside that world*. "Nice layout + scroll reveals + a glowing blob" gets rejected every
time, and so does "product shot on a dark gradient with tidy controls".

## 1. Frame

- **Job story:** *When [situation], I want to [motivation], so I can [outcome].* Unknown → ask, or state it as an assumption.
- **Pick the ambition the brief asks for**, and spend effort there:

| Brief | Invest in | First proof |
|---|---|---|
| Brand, portfolio, showcase, "premium", "award", "full of animation" | A world that fills the screen and one signature interaction (step 2) | The signature running on real content in a bare page |
| Launch, editorial, marketing | The offer is clear and its best evidence is explorable | First screen read on a phone; main action reachable with no waiting |
| App, tool, dashboard | The hardest decision, cost of a mistake, speed of repeat use | A realistic task with changing data, plus one failure recovered |
| Component or design system | A behavioural contract that survives two different consumers | The same component in two contexts with long content |

- Name the visitor's emotional state on arrival. Check what exists (tokens, components, conventions) and reuse it.

## 2. Concept (brand, showcase and launch work)

1. **Research first.** Look at 3-4 current award winners in the same field (Awwwards Sites of the Day, FWA) in a
   real browser. Note each one's single idea in one line. This sets the bar.
   **[Jarvis]** Look with `open_url` and `screen_look`. When the screen cannot be used, work from the part `concepts` and say that no current site was looked at.
2. **Pitch 2-3 worlds**, four lines each:
   - **World:** the metaphor (a field through the seasons, a film being projected, a dive, a room you stand in).
   - **Visitor's role:** what they *do* (run through it, pour, wind, dive, move the sun, ask).
   - **Signature interaction:** the one thing people would screen-record and share.
   - **Arc:** how the page moves from opening to ending (dawn to night, surface to seabed, leader to credits).
3. **Let the user pick**, then build only that one. With no one to ask, pick one and say why in the handoff.
4. **Substitution test:** swap in an unrelated brand. If the world still works untouched, it isn't about the
   subject yet. **Four beats:** invite → response on contact → reveal under sustained input → what stays on release.
5. "It feels basic" is never fixed by more effects. Change the **world or the mechanic**.

Pattern library, worked examples and the rejected list: `references/concepts.md`.

## 3. Art direction and system

- **Compose a still frame first** with real content: focal object, negative space, reading order, primary action.
  A frame from the middle of any animation must also look intentional.
- **The world fills the screen.** Content is the world's furniture (chapters are seasons, products hide in the
  scene, projects are rooms), not a card grid floating on a gradient.
- **Type with character:** a display face with a voice (a soft serif, a condensed grotesk) plus a quiet sans or mono.
  A lone default UI font is for product screens, never brand work. Expressive scale on the golden ratio
  (16 → 26 → 42 → 68 → 110 → 178 px); product scale on 1.25.
- **Palette and texture come from the world**: barley and loam, paper and graphite, concrete and dusk light.
- **Tokens:** semantic (`--color-action`) over primitives (`--gold-400`); gradients and scene colours are tokens too.
  Spacing in φ steps for brand work, a 4-based scale for product. Text passes WCAG AA; colour is never the only signal.
- **Real content only**: real names, products, prices, links. Never lorem ipsum.

## 4. Build

- **[Jarvis]** The stack below is for a project outside the workshop that has it, or where the owner agreed to install it.
- **Brand/showcase stack:** Vite + vanilla JS, GSAP + ScrollTrigger, Lenis. three.js when the world is 3D; raw
  WebGL for full-screen shaders; WebAudio for synthesised sound, always muted behind a visible toggle.
  **Product:** the project's existing stack.
- One file of copy (`content.js`) and one file a person edits to make it theirs (`config.js`).
- **Prove the signature first** in a bare page, and screenshot it before building anything around it.
- Every effect has a non-WebGL fallback, a reduced-motion path and a phone layout **designed for touch**, not
  shrunk. Heavy or 3D worlds also get a **Simple view** that shows everything without the simulation.
- Recipes (instanced fields, page curl, film burn, fluid, live shadows, depth dive, 3D room, sound):
  `references/techniques.md`. Engineering traps: `references/motion-engineering.md`.
  Generated images: `references/imagery.md` (API keys live in env files, never in client code or output).

## 5. Every state

Interactive elements: default, hover, **focus-visible**, active, disabled, loading, error, selected. Screens: empty,
loading, partial, error, success, offline. Async: **the newest request wins**, input survives failure, and empty,
no results and failed are different states. Keyboard-operable, semantic HTML first, labels on every field, a way
out of every modal. Partial builds link only to sections that exist or to targets the brief names.

## 6. Emotion, copy and honesty

- Clarity beats cleverness. Voice stays constant; tone shifts (warm on success, calm on errors).
- Errors say what happened, why, what to do next and what was kept. Empty states invite a first action.
- **Peak-end:** one big delight at the end of a real accomplishment, never in a frustration valley.
- Imagery: a diverse cast by default; check it against the category's advertising norms.
- **Honesty:** label AI-generated imagery and demo data. Copy matches what images print. Invented product facts are
  listed as assumptions in the handoff. Regulated categories (alcohol, finance, health) get their gate or disclosure.

## 7. Motion: two registers

**World motion** (the scene, the signature, the arc) can be rich, continuous and long. Protect its performance
budget, make it steerable, and let it carry the story: seasons, light, depth, time.

**Interface motion** (buttons, menus, forms, toasts) stays quick and quiet:

| Token | Value | Use |
|---|---|---|
| `--dur-1` | 100ms | press, focus, toggle |
| `--dur-2` | 200ms | hover, small enter |
| `--dur-3` | 300ms | panels, drawers, modals |
| `--dur-4` | 450-550ms | hero choreography |
| `--ease-out` | `cubic-bezier(0,0,.2,1)` | entering |
| `--ease-in` | `cubic-bezier(.4,0,1,1)` | leaving (exits ~20-30% shorter) |
| `--ease-settle` | `cubic-bezier(.16,1,.3,1)` | large reveals that land softly |

Both registers:
- **Never block the main action** on choreography. An intro is about a second, plays once per session, waits only on
  fonts and the hero asset, and can never hang.
- Travel uses `transform` and `opacity` (short colour fades are fine). Things leave the way they came.
- Scroll scenes derive state from progress, so scrolling back reverses cleanly and deep links work.
- Gestures: one owner of progress, the grip stays with the pointer, release hands velocity to a spring.
- Reduced motion removes autoplay, travel and parallax but keeps user-driven interaction and the same information.

## 8. Verify, polish, ship

- **[Jarvis] Real browser, every section** (in place of the script `walk.py`): the workshop opens every page by itself in a
  hidden browser, uses it, looks for script errors and sideways overflow on a phone width, and looks at one picture at
  1280 pixels. Read what it found with `project_status`. Then look yourself: `open_project`, and `screen_look` with a picture
  at the opening, in the middle and at the end. Drag, reduced motion and other sizes it does not try: say what nobody tried. Jump through the site's own navigation, not `window.scrollTo`, under smooth scroll.
  Hidden preview panes stall animation frames; WebGL in headless browsers renders slowly in software. Details:
  `references/verification.md`.
- **Polish checklist**, each a real miss: nothing overlaps the subject or the copy (including fixed HUDs and the
  sun behind a headline); no debug artefacts or console noise; the motion really does what it claims; no dead
  gaps, no cropped text on phone; every link and CTA goes somewhere.
- **Taste gate:** put a frame beside the winners you researched. Would it be shortlisted? If not, it isn't done:
  return to step 2 or 3, not to more effects.
- **Critique:** job story met and primary action reachable everywhere? All states? Tokens only? Honest copy?
  Every animation has a job and a reduced-motion path? Signature passes substitution? What would you cut?
- **Ship:** `vite build --base ./` and check the trailing-slash trap (**[Jarvis]** only in a project with Vite; a workshop page is ready as it is). Hand off with the rationale: the concept and
  alternatives rejected, what was exercised and how (emulation vs a real device), known limits.

## References

| Read | When |
|---|---|
| `references/concepts.md` | pitching worlds; checking the rejected list |
| `references/techniques.md` | building a world: instanced fields, shaders, page curl, film burn, fluid, shadows, sound |
| `references/motion-engineering.md` | GSAP/ScrollTrigger/Lenis, canvas, gestures, frame loops |
| `references/verification.md` | before calling anything done; building and shipping |
| `references/imagery.md` | generating or preparing images, cut-outs, sprite sheets |
| `references/animation.md` | interface motion principles, stagger maths, motion tokens |
| `references/emotion.md` | persona, onboarding, delight, trust and fear, outage copy |
| `references/design-systems.md` | tokens, component APIs, governance, versioning |
| `references/product-design.md` | research, story-first, sketching, prototyping, testing |
| `references/design-thinking.md` | an ambiguous problem needing empathise → test |
| `references/design-engineering.md` | prototype fidelity, the design↔code handshake |
| `references/process-and-teams.md` | critique, rationale and handoff templates, DesignOps |
