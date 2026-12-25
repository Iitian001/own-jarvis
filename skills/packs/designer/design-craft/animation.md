---
about: Interface motion principles, stagger maths, motion tokens
---

# UI Animation Principles — Distilled Reference

Source: Animation Handbook (Ryan McLeod / Design Better)
Numbers marked [BOOK] come directly from the book.
Numbers marked [INDUSTRY] are standard practice not stated in the book.

---

## Why Animation Exists in UI

Animation is not decoration. Its core job is to close the gap between human expectation and digital behavior. Because computers operate at speeds imperceptible to humans, elements appear and disappear instantly — which is cognitively unnatural. By introducing motion between states, designers give the brain enough time to observe change, build spatial models, and understand cause and effect. [BOOK]

Animation delivers four concrete functions:

1. **Context** — shows where things come from, where they go, and how the digital space is laid out spatially
2. **Attention** — motion has an evolutionary command over the eye; it shows rather than tells
3. **Emotion** — tone (playful, calm, sharp) is communicated through timing choices, not just visuals
4. **Discovery** — hinting at off-screen content or inviting further gesture exploration

Good animation is obvious, felt, and nearly invisible all at once. It supports wayfinding without demanding attention. [BOOK]

---

## The 7 Principles (from the book)

### 1. Timing and Pacing

Timing is the control over when and how long elements animate. Pacing is the rate of speed within that duration.

**Key threshold [BOOK]:** It takes approximately 100 milliseconds of motion to make a state change perceptual to the human eye. That is the minimum floor for transitions that communicate change.

Linear motion (uniform speed) is perceptible but feels wrong because it has no acceleration — an impossibility in the physical world. All objects have forces that start and stop them. Use easing functions to provide that sense of acceleration and deceleration. [BOOK]

**Easing rule of thumb [BOOK]:** Ease-out (fast start, slow finish) for elements entering or gaining attention. Ease-in (slow start, fast finish) for elements leaving or losing attention. Ease-in-out for elements moving between neutral states.

Timing sculpts the perceived mood and speed of an interface. The same visual transition can feel urgent, playful, or serene depending entirely on duration and easing choices. [BOOK]

### 2. Staging

Staging is motion that prepares the viewer for a larger change. A brief pause or directional cue before a state changes gives the eye time to notice and anticipate. [BOOK]

Example: When a number counter changes value, adding directional motion (up for increase, down for decrease — like a flipboard or click-counter) communicates the direction of change with less cognitive load than a plain number swap. [BOOK]

Staging is especially valuable for transitions where the user's eye may be elsewhere: a brief neutral moment or cue redirects attention to the about-to-change element.

### 3. Follow-Through

Simple easing functions feel appropriate for opacity and color changes but feel mechanical for position/motion. Follow-through allows an object to slightly overshoot its final position, then settle back — like a hand reaching for something or paper towel pulling off a roll. [BOOK]

This spring effect can be implemented via timing functions that overshoot the final value before returning. The springiness should be "on the verge of being perceived" — sub-perceptual, lending weight without calling attention to itself. [BOOK]

Springs do not belong everywhere. Reserve them for gestural, tangible interactions (cards, drawers, toggles) where physicality adds credibility.

### 4. Secondary Action

Secondary action is a subtle supporting motion that runs alongside the primary animation — the micro-expression that distinguishes genuine from mechanical behavior. In digital UI, this might be a subtle glow on a button when tapped, a slight compression of surrounding elements when a card expands, or a soft ripple after a selection. [BOOK]

The rule: secondary action never competes with or steals attention from the primary motion. It is punctuation, not content. When implemented with restraint, it makes interactions deeply satisfying without being noticed consciously. [BOOK]

### 5. Overlapping Action (Offset and Stagger)

When a group of related elements all animate together identically and simultaneously, they read as a single rigid object. Staggering their start times — so each element begins slightly after the previous — implies a loose connection between them, like pulling a chain. This communicates that each item is distinct and interactive. [BOOK]

**Pro tip from the book [BOOK]:** Use an easing or decay formula (such as square root) on the stagger delay, not a fixed increment. As the number of elements grows, equal increments accumulate to a heavy, sluggish feel. A decaying delay makes later items appear to accelerate, like links whipping off a chain. Optionally, give the last element a slightly longer duration for a punctuation effect.

**Warning [BOOK]:** Offset can increase visual fatigue by splitting one motion track into many. Keep stagger values tight. An offset that works for 3 items may feel slow and gratuitous at 12.

### 6. Appeal

Appeal is the animated equivalent of branding — imbuing interactions with personality that makes them memorable. A dating app uses springier animations; a synthesizer keeps motion fast and tight; a social app releases a burst of color on a like action. [BOOK]

Appeal is not about excess. It's about the distinctive click, snap, or bounce that becomes associated with a brand. It differentiates without distracting.

### 7. Nuance

Restraint produces the most effective animations. When new techniques are learned, the temptation is to over-animate. Real-world contexts (biking, dense UIs, low attention states) demand that motion adds clear value without stealing focus. [BOOK]

Good nuance means: whittle animation down until it is subtle, felt, and nearly unseen. The disapproving shake of a password field communicates exactly as much as an animated alert, with less interruption. [BOOK]

---

## Continuity, Consistency, and Spatial Models

Consistency in animation does not mean everything moves the same way. It means every motion is derived from common principles. When the spatial metaphor is consistent — elements entering from the right return to the right, drawers slide in from the direction their trigger implies — users build an accurate mental map. Breaking that model adds cognitive load. [BOOK]

Connected-element transitions reinforce consistency. When two states share an element (a thumbnail that expands to a detail image), animating that shared element in-place is superior to sliding the entire view in from off-screen. It preserves the mental connection between what was tapped and what appeared. [BOOK]

---

## Building Blocks (from Headspace's system) [BOOK]

The Headspace team distilled animation to four variables that fully describe any transition:

1. **Behavior** — the action an object takes (direction, entry/exit path)
2. **Easing** — the rate of movement from A to B
3. **Duration** — how long the animation lasts
4. **Sequencing** — the order of operations when multiple elements animate

Document these four values for every animated component in a design system.

---

## Design System Integration (from Google Material) [BOOK]

Motion should be a first-class ingredient in a design system, not a footnote. Google Material defines three motion roles:

- **Informative** — shows spatial/hierarchical relationships and previews the result of an action
- **Focused** — directs attention to what is important
- **Expressive** — adds brand personality and humanity

Include motion in the design system from the start. Teams that add it later produce animations that feel tacked on. Codify every curve, duration, and sequencing rule as a reusable token so engineers can implement correctly without negotiating details per-screen.

---

## Accessibility [BOOK]

Every visual animation must have an accessible equivalent. Concretely:
- For web: set `aria-invalid`, `aria-live`, or appropriate ARIA attributes on animated state changes
- For mobile: provide accessibility hint text for every animated cue
- Design minimums for notification durations: screen readers need time to process content before it disappears
- Always design animated interactions (like pull-to-refresh) with accessible label alternatives from the start

---

## Implementation Guidance [INDUSTRY — not from the book]

### Duration Tokens

| Token | Value | Use |
|---|---|---|
| `duration-instant` | 80ms | Micro-feedback (button press, focus ring) |
| `duration-fast` | 150ms | Simple state toggles (checkboxes, tooltips) |
| `duration-base` | 200ms | Most UI transitions |
| `duration-moderate` | 300ms | Panel slides, modal entrance |
| `duration-slow` | 400ms | Full-screen transitions, complex choreography |
| `duration-deliberate` | 500ms | Onboarding, hero reveals |

The book's 100ms perceptual floor [BOOK] means anything shorter than ~80ms is functionally invisible. For animated feedback to register, stay at or above 100ms.

### Easing Cubic-Bezier Values

| Role | CSS | Use |
|---|---|---|
| Ease-out (enter) | `cubic-bezier(0.0, 0.0, 0.2, 1)` | Elements entering, gaining attention [aligned with BOOK rule] |
| Ease-in (exit) | `cubic-bezier(0.4, 0.0, 1, 1)` | Elements leaving, losing attention [aligned with BOOK rule] |
| Ease-in-out (move) | `cubic-bezier(0.4, 0.0, 0.2, 1)` | Positional shifts between states |
| Spring (follow-through) | Use Framer Motion `spring` or `cubic-bezier(0.34, 1.56, 0.64, 1)` | Gestural interactions, cards, drawers [aligned with BOOK follow-through] |
| Linear | `linear` | Audio/video scrubbing, progress fills only |

### Framer Motion Patterns

```js
// Stagger with decay — aligned with BOOK's chain/decay guidance
const container = {
  animate: { transition: { staggerChildren: 0.05, staggerDirection: 1 } }
};
// For longer lists, decay the stagger so the total stays short (later items arrive faster):
// delay(i) = base * Math.sqrt(i)   e.g. base 0.06s → 0, 0.06, 0.085, 0.10, 0.12 … (12 items ≈ 0.2s total)
// <motion.li transition={{ delay: 0.06 * Math.sqrt(i) }} />
// Cap the whole sequence: if total stagger > ~300ms, cut base or animate the group as one.

// Follow-through spring — aligned with BOOK's overshoot guidance
const spring = { type: 'spring', stiffness: 300, damping: 24 };

// Enter/exit — aligned with BOOK's ease-out for enter, ease-in for exit
const item = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ease: [0.0, 0.0, 0.2, 1], duration: 0.2 } },
  exit: { opacity: 0, y: -4, transition: { ease: [0.4, 0.0, 1, 1], duration: 0.15 } }
};
```

### GSAP Stagger with Decay

```js
// Decaying stagger — aligned with BOOK's sqrt/easing decay guidance
gsap.to(items, {
  opacity: 1, y: 0,
  stagger: { each: 0.05, ease: 'power2.out' },
  ease: 'power2.out',
  duration: 0.2
});
```

### prefers-reduced-motion

Reduced motion means *less movement*, not *no feedback*. Remove travel, parallax, zoom, spin and
autoplay; keep short opacity/colour fades so state changes stay perceptible.

```css
/* Author motion as opt-in, so reduced-motion is the default path */
.card { opacity: 0; transition: opacity 150ms ease-out; }
.card.is-in { opacity: 1; }
@media (prefers-reduced-motion: no-preference) {
  .card { transform: translateY(8px); transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out); }
  .card.is-in { transform: none; }
}
```

Blanket safety net for legacy CSS (last resort, it also kills useful fades):

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

For Framer Motion, use the `useReducedMotion()` hook and swap animated values to their final state directly when it returns true.

### Performance

Animate only `transform` and `opacity`. These are composited on the GPU and avoid layout/paint recalculation. Never animate `width`, `height`, `top`, `left`, `margin`, or `padding` in runtime transitions — use `transform: scale()` or `transform: translate()` equivalents instead.

---

## Anti-Patterns

- **Linear easing on positional motion** — always use a curved easing for anything that moves in space [BOOK]
- **Uniform stagger with long delays on large lists** — creates fatigue and slow perceived performance [BOOK]
- **Springs everywhere** — reserve follow-through for gestural, touchable elements [BOOK]
- **Animation without an accessible alternative** — a visual-only change is inaccessible [BOOK]
- **Animations added after design is finished** — they feel tacked on; include motion in wireframing [BOOK]
- **Over-animating when learning new techniques** — step back and evaluate real-world context [BOOK]
- **Inconsistent spatial metaphors** — if content slides in from the right it must slide out to the right [BOOK]
- **Animating layout properties (width/height) at runtime** — janks the frame rate [INDUSTRY]
- **No `prefers-reduced-motion` support** — excludes users with vestibular disorders [INDUSTRY]

---

## Review Checklist

- [ ] Does every animation have a clear functional purpose? [BOOK]
- [ ] Are entering elements eased-out, exiting elements eased-in? [BOOK]
- [ ] Are durations above the 100ms perceptual floor? [BOOK]
- [ ] Is stagger using a decay/easing formula rather than fixed increments for lists > 5 items? [BOOK]
- [ ] Are springs reserved for gestural interactions, not every transition? [BOOK]
- [ ] Does secondary action stay subordinate to — never competing with — the primary motion? [BOOK]
- [ ] Are shared elements animated in-place rather than sliding whole views? [BOOK]
- [ ] Does every animated state change have an accessible label/ARIA announcement? [BOOK]
- [ ] Are motion values codified as tokens in the design system? [BOOK]
- [ ] Is `prefers-reduced-motion` handled? [INDUSTRY]
- [ ] Are only `transform` and `opacity` being animated at runtime? [INDUSTRY]
- [ ] Have animations been prototyped in code (not just in a design tool) to validate timing? [BOOK]
