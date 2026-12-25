---
about: Prototype fidelity, the design↔code handshake
---

# Design Engineering — Distilled Reference

Source: Design Engineering Handbook (Shelburne, Oduye, Williams, Lou / Design Better)

---

## What Design Engineering Is

Design engineering is the discipline that operates at the intersection of design and front-end engineering. It is not a generalist role — it specializes in the challenges that emerge when visual intent meets technical implementation. The practitioner (design engineer) contributes wireframes, mockups, code prototypes, and production components. They are fluent in both disciplines and use that fluency to accelerate delivery and reduce risk.

Two roles often live under this umbrella:
- **Design technologist (validation)** — rapid prototyping, storytelling, A/B testing setup, user research support. Optimized for speed and iteration.
- **UI engineer (implementation)** — production-level, performant, accessible components. Optimized for code quality and correctness.

Both roles share one mission: build the right thing before you invest fully in building the thing right.

---

## Core Mandate

Design engineering addresses three failure modes common to product teams:
1. Design and engineering working sequentially ("handoff"), which defers feasibility discovery until it is expensive
2. Skill siloing that leaves animation, interaction design, and accessibility unowned
3. Duplicated effort as teams reinvent solved patterns without a shared system

The alternative is a **handshake model**: designers and engineers work in parallel. Prototypes, edge cases, and feasibility constraints surface continuously — not at the end of a sprint.

---

## The Design Engineering Process

### Start with Framing

Before writing a line of code or placing a pixel, articulate the purpose:

> "This prototype tests whether [hypothesis] helps [user] with [problem]. We will know it worked if [observable signal]."

This scopes the work and prevents over-investment in unvalidated directions.

### Prototype Fidelity Ladder

Match fidelity to the question being answered. Higher fidelity costs more time — spend it only when the question requires it.

| Fidelity | Method | Best for |
|---|---|---|
| Sketch / paper | Pen, paper, tape | Generating many ideas; aligning on direction |
| Lo-fi static | Wireframe clickthrough | Information architecture, user flow |
| Hi-fi static | Pixel-complete mockup | Visual design, content validation |
| Interactive code | HTML/CSS/JS with mock data | Interaction, edge cases, animation, responsive behavior |
| Live-data prototype | Interactive code with real API | Data visualization, complex state, real-world performance |

The closer the prototype to the end experience, the more accurate the feedback. Use mock data to avoid privacy concerns during early testing. If the product involves data visualization, always test with real data before shipping — mock data hides shape and scale problems.

### Branching Exploration

The first solution is almost always not the best. Use version branches to maintain multiple directions simultaneously. Build from previous ideas rather than discarding them — understand why a direction failed before pivoting. Share early and often, before emotional attachment sets in.

---

## Collaboration Model

### Translate, Don't Just Talk

The gap between design and engineering is a clash of mental models shaped by different prior knowledge. The design engineer's job is to translate between these models. Practical translation work:
- Align on shared vocabulary ("component" means the same thing to design and engineering)
- Surface mental models by making work visible early (prototypes, component libraries, documented patterns)
- Build systems that encode translation decisions so they are not relitigated every sprint

### Build Systems, Not Just Relationships

Informal collaboration that depends on one person being present is not a system — it is invisible labor. When that person goes on leave, everything breaks. Durable collaboration requires:
- A component library as a single source of truth
- Documented conventions for how patterns are created and owned
- Preview environments so work is testable without local setup
- Shared rubrics for what "done" means across design and code

The pattern to avoid: becoming the bottleneck. If collaboration depends on your presence, you have not built a system.

---

## Design Systems

A design system is not a gallery of screenshots — it is a living codebase of reusable, documented, production-ready components underpinned by design tokens.

**Tokens first.** Color, spacing, typography, duration, and easing values should exist as named tokens, not hardcoded values. Tokens allow global changes from one place.

**Treat animation as first-class.** Leaving motion out of a design system causes teams to reinvent timing curves and durations per screen. Codify easing presets and duration tokens alongside color and spacing. Expose these so a developer implementing a new component does not need to negotiate animation details with a designer.

**Components over overrides.** A design system component that is overridden per-screen is a liability. If overrides are common, the component is under-specified. Surface variation as documented variants, not ad hoc tweaks.

**Documentation is the product.** A component without usage documentation is barely better than no component. Document: when to use it, when not to, accessibility requirements, and behavioral specifications (states, transitions, edge cases).

---

## Accessibility

Accessibility is not an audit-phase checklist item. It is a continuous design and engineering constraint applied from the first prototype.

Imperatives:
- Every animated state change needs an accessible announcement (ARIA live regions, `aria-invalid`, screen-reader hint text)
- Interactive prototypes must be keyboard-navigable before shipping to usability tests
- Set minimum animation durations for notifications so screen readers have time to process before content disappears
- Test with a screen reader as part of prototype validation, not just at QA
- Design engineers own accessibility at the component level because they write both the spec and the code

---

## Performance

Performance is a design quality. Code that is correct but slow produces an experience that feels broken.

Imperatives:
- UI engineers evaluate code as performant to the millisecond — this is a hiring criterion, not a goal
- Prototypes must be buildable at acceptable performance before feature launch
- Avoid over-engineering prototypes; resist adding unnecessary technologies; keep scope to what is being tested
- Animate only `transform` and `opacity` for runtime motion
- Interactive prototypes with real data reveal performance problems that mock-data prototypes hide — that is part of their value

---

## How to Think as a Design Engineer

**Mindset over process.** The most important contribution is curiosity and the ability to hold both design and engineering values simultaneously. Care as much about users as about code quality.

**Speed to learning, not speed to shipping.** The goal of rapid prototyping is to learn fast. The question is always: what is the cheapest way to answer this specific question?

**Make tradeoffs explicit.** When a design is technically challenging, surface the tradeoff (cost, quality, timeline) so the team can decide — do not silently simplify the design or silently absorb the engineering cost.

**Measure success by team outcomes.** Design engineers succeed when the design system advances, when tools improve, when teams ship faster. Invisible work only the design engineer can do is a system failure, not a contribution.

**Work in the open.** Deploy prototypes to preview links. Post work-in-progress. The earlier work is visible, the lower the cost of pivoting.

---

## Anti-Patterns

- **Waterfall handoff** — design finishes, throws specs over the wall; engineering discovers feasibility problems late
- **Skill siloing** — no one owns the intersection; animation, accessibility, and interaction design fall through the cracks
- **Invisible labor** — one person bridges design and engineering through heroic effort; the system breaks when they leave
- **Over-engineered prototypes** — spending two sprints on something a paper sketch would have answered
- **Under-specified components** — shipping a component with no documentation or behavioral spec
- **Tokens as an afterthought** — hardcoding values in components and migrating to tokens later is expensive
- **Accessibility at QA** — finding keyboard navigation and screen reader failures at QA delays launch
- **Reinventing solved problems** — not checking the design system before building a new pattern

---

## Checklist

- [ ] Is the prototype's purpose and hypothesis written down before building starts?
- [ ] Is fidelity matched to the question being asked?
- [ ] Is data as close to real as the question requires?
- [ ] Are designers and engineers working in parallel (handshake), not sequentially (handoff)?
- [ ] Is work deployed to a preview link that stakeholders can open without setup?
- [ ] Are design tokens defined before components are built?
- [ ] Does every component have documented states, variants, and usage guidance?
- [ ] Is animation codified in the design system alongside color and spacing?
- [ ] Are accessibility requirements specified per component?
- [ ] Has the prototype been tested with keyboard navigation and a screen reader?
- [ ] Has performance been validated with real data where data shape affects the UI?
- [ ] Is the team aligned on shared vocabulary across design and engineering?
