---
about: GSAP/ScrollTrigger/Lenis, canvas, gestures, frame loops
---

# Motion engineering: traps and patterns

Each rule below comes from a bug that shipped into a real build and was caught in verification.

## One property, one owner

- An element's `transform` belongs to **either** CSS **or** a JS tween, never both. GSAP caches the
  computed transform when a tween starts; if a CSS class (e.g. `.nav.is-hidden { transform: translateY(-100%) }`)
  was active at that moment, GSAP writes it back inline forever and the class stops working.
  Fix: animate the element's **children** for intros, and leave the bar's own transform to CSS.
- Two tweens on the same property fight. Split them across properties: idle float on `yPercent`,
  tap-hop on `y`; parallax on `x`, entrance on `opacity`.
- Don't put a CSS `transition` on a property GSAP animates every frame.
- A CSS entrance animation with `animation-fill-mode: both` keeps overriding later opacity changes from JS or
  classes. Use `visibility`, a different property, or end the animation before toggling.

## GSAP + ScrollTrigger

- A timeline you pass to `ScrollTrigger.create({ animation })` must be created with `{ paused: true }`.
  Otherwise it autoplays to the end on its own, and the scroll position and the visuals disagree.
- Snap labels must sit **inside** the timeline's duration. `addLabel("x", "+=0.15")` after the last tween
  puts the label past the end. Add a short empty tween (`tl.to({}, { duration: .15 })`) to give each beat a
  resting interval, then the label.
- `.from()` tweens record the *current* value as the end value. If CSS hides elements before the intro
  (`opacity: 0` to prevent a flash), `gsap.set(els, { opacity: 1 })` **before** building the timeline.
- Use `gsap.matchMedia()` for desktop-only pins and return a cleanup that removes any classes you added.
- Use `invalidateOnRefresh: true` and function values for anything measured (`x: () => -dist()`), and call
  `ScrollTrigger.refresh()` after fonts and images load.
- Stagger functions receive `(index, target, list)`; a decaying stagger is `i => base * Math.sqrt(i)`.

## Smooth scroll (Lenis)

- Pipe Lenis into ScrollTrigger: `lenis.on("scroll", ScrollTrigger.update)` and drive Lenis from
  `gsap.ticker`. Set `gsap.ticker.lagSmoothing(0)`.
- Stop Lenis while a modal, age gate or menu locks the page, and start it again on close.
- Smooth scroll breaks expectations for some visitors: skip it under reduced motion, and keep anchor links,
  the Back button and deep links working. Native `scroll-behavior: smooth` is often enough.

## Frame loops, canvas and springs

- `requestAnimationFrame` timestamps can be **earlier** than a `performance.now()` you recorded just before.
  Clamp frame time: `dt = clamp((now - last) / 1000, 0, 1 / 20)`. Strict spring helpers throw on negative time.
- Share one clock. Sleep the loop when the scene is off screen (IntersectionObserver) and wake it on input.
- Bound the canvas backing resolution: `dpr = Math.min(devicePixelRatio, 2)`; resize with a ResizeObserver.
- **Preload every asset a control can swap in** (product variants, textures). Loading on first selection
  shows an empty stage.
- Retargetable critically-damped spring: on release, pass the pointer velocity, then set the new target.
  For oscillation (liquid slosh), use the spring as a decaying **envelope** multiplied by a sine.
- Simulations must be deterministic in scroll scenes: derive state from progress, don't accumulate it.
  Stochastic detail (bubbles, particles) can vary; positions and levels must not.

## Gestures

- Hit area: a dedicated element with `touch-action: none` over the draggable object only, so the rest of
  the page still scrolls on touch. Use `setPointerCapture` (wrapped in `try`, since synthetic test events
  throw) and handle `pointerup`, `pointercancel` and `lostpointercapture` with one release function.
- While held, render the object exactly at the pointer. On release, hand off to physics.
- Rotation gestures (tipping a can, turning a dial) can match the **angle**, not the exact grab point. Grab away
  from the pivot: at the pivot the angle is undefined.
- Provide a keyboard/native equivalent that drives the same state (a range input, a radio group).
- Announce **outcomes** with `aria-live` ("A full glass of Craft Lager"), not every frame.

## Text splitting

- Split headings into lines or words with spans, but keep one semantic heading and the readable text.
- Mask lines with `overflow: hidden` plus a little padding so ascenders and descenders aren't clipped.
- Escape user or content text before injecting it with `innerHTML`.

## Layout gotchas seen in practice

- A percentage `height` on a grid item resolves against an auto-sized row: the child overflows.
  Size from a variable on the container (`--stage-h`) instead.
- `display: grid` (or flex) on an element overrides the `hidden` attribute. Add `[hidden] { display: none }`
  for that component.
- Set `height: auto` on images that have `width`/`height` attributes and a CSS width, or they stretch.
- Fixed nav plus pinned sections: offset pinned content by the nav height, and keep the purchase/primary
  action reachable inside every pinned scene.
