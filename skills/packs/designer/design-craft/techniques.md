---
about: Building a world: instanced fields, shaders, page curl, film burn, fluid, shadows, sound
---

# Technique recipes

Read the one you need. Each is how a shipped site did it.

## Living field parted by the cursor (Barley Run)
three.js `InstancedBufferGeometry`: one plane (1×6 segments) instanced 26k times on desktop and 9k on phones.
Per-instance attributes: position and height (`aOffset`) and phase, variant, width and lean (`aParams`).
- **Plants:** draw 4 variants into one canvas atlas. Encode *shading* in red, an *ear mask* in green and coverage in
  alpha, then tint in the shader from season colours (`mix(uStalk, uTip, tex.g)`). Thin stalk, slender ear and long
  awns read as barley; wide leaves read as grass.
- **Billboard** each plant around Y toward the camera in the vertex shader.
- **Wind:** `sin(t*1.8 + phase + x*0.5)` times a slow gust field, weighted by `h²` so the base stays planted.
- **The wake:** a ring buffer of 16 trail points `vec4(x, z, strength, 0)`. Each plant sums
  `w = (1 - smoothstep(0, R, d))² * strength` and bends away along the normalised offset; strengths decay each frame.
  Raycast the pointer against a plane at mid-stalk height (not the ground) so the parting sits under the cursor.
  When nobody moves for a few seconds, an idle "hare" path writes to the same trail.
- **Seasons:** a palette array (stalk, tip, sky top and bottom, fog, ground, particles, frost, light) lerped by a
  scroll-driven season value; fog takes the sky's bottom colour so the horizon dissolves.
- **Hidden objects:** small textured planes inside the field are occluded by stalks and found when the wake reaches
  them; on discovery they spring up out of the crop and stay.
- **Particles:** one `Points` cloud whose fall speed, size and colour change by season (pollen, dust, snow).

## Pencil sketch that paints into colour (Sketchbook)
One WebGL canvas redraws every `[data-paint]` image as a live pencil sketch: Sobel edges plus hatching, with a "line
boil" that reseeds turbulence eight times a second so the graphite feels hand-drawn. A cursor lens uniform blooms the
real image through with watercolour bleed. Read each figure's CSS opacity into a uniform, or GL images ignore fades.

## Analytic page curl (Sketchbook)
Each column of a page follows a circular arc, with the corner leading the turn:
`X = (sin(a) - sin(a - b*x)) / b`, `Z = (cos(a - b*x) - cos(a)) / b`. Shade with `0.74 + 0.26 * abs(cos(theta))`
so both pages keep the same brightness. Typeset text pages onto a 2D canvas used as a texture.

## Walk cycle that really walks (Garden Walk)
Slice a generated sprite sheet at the emptiest column between figures, stack all frames as `<img>` elements and toggle
visibility (swapping `src` flickers). Sequence `[0,1,2,3,5,1,2,4]`, idle frame 1. Advance by time:
`cycle += dt * clamp(speed / stepPx, 7, 13)`, and keep walking 0.22 s after scrolling stops.

## Projector with film-burn cuts (Film Reel)
One full-screen shader with two plates (outgoing, incoming) and a burn transition, plus Ken Burns drift, 24 fps grain,
gate weave, flicker, scratches and letterbox. A "screenplay" array gives each segment a scroll length;
`lenis.scrollTo(segmentStart)` handles jumps.

## Streaming answer that builds the page (Writes Itself)
Split the answer like a BPE tokenizer and stream raw markdown token by token; then each block assembles into its
designed component and images denoise in. Answers are lists of blocks routed from the question; no model call needed.

## Fluid cup and latte art (Ember & Origin)
Raw WebGL2: a small stable-fluids simulation (velocity plus milk dye) on a disc for the surface, and one scene shader
for glass, refracted body, crema, art, stream and steam. Scroll drives the pour; pointer drags inject velocity and dye.

## Sun and live shadows (Monolith Atelier)
three.js buildings as lists of boxes (size, centre, material). The pointer sets the sun's azimuth and elevation with
soft shadow maps, a sky gradient and light shafts. A keyboard shortcut or button advances one hour. Then a blueprint
pass redraws each building as line art.

## Variable-type specimen line (Meridian)
Split the word into letter spans; each letter's `font-variation-settings` weight follows its distance from a draggable
line, the grip's height sets width. Fit the type to the **widest** possible state so dragging never overflows, and
give the grip slider semantics (`role="slider"`, arrow keys, `aria-valuetext`).

## Depth dive (The Descent)
A depth model with light, colour (red dies first, then green), pressure and temperature profiles. Content decides
where each depth anchor sits on the scroll. One 2D canvas draws all light: shafts, darkness, the pointer lamp, marine
snow, bubbles and bioluminescence.

## 3D room you stand in (Developer Room)
A path-traced equirectangular interior keeps baked light and loads fast on phones; live three.js objects sit in it,
each `{ root, hit, react(), update() }`, with a Raycaster for hover and click. Fixed config slots for personal content,
an "Enter" gate, a Simple view and reduced motion.

## Procedural sound
WebAudio only: brown noise through a breathing low-pass for wind; gated sine pulses near 4.5 kHz for crickets; rising
chirp runs for birds; 24-per-second noise ticks for a projector; a pad whose chord changes per scene. Mix by scene or
season with `setTargetAtTime`. Start muted behind a toggle.

## Shared plumbing
`gsap.ticker.add(t => lenis.raf(t * 1000))` with a single rAF loop and `gsap.ticker.lagSmoothing(0)`. Stop Lenis
during gates and intros. The intro waits on `document.fonts.ready` (capped at ~1.5 s) and the hero asset only.
