---
about: Tokens, component APIs, governance, versioning
---

# Design Systems — Distilled Reference for Frontend Agents

Source: *Design Systems Handbook* (Suarez, Anne, Sylor-Miller, Mounter, Stanfield — DesignBetter.co)

---

## 1. What a Design System Is and Its Parts

A design system is a collection of reusable components, guided by clear standards, that can be assembled to build any number of applications. Its primary value is making design reusable so that scale becomes possible.

**Core parts:**

- **Design language** — the visual vocabulary: color, typography, spacing, iconography, elevation, motion, voice and tone. It is the "why and what" behind every visual decision.
- **Design tokens** — name/value pairs stored as data that abstract design properties from implementation. They are the subatomic layer: `SPACING_MEDIUM: 1rem`. Tokens store colors, spacing, sizing, and animation durations and can be compiled into platform-specific output (CSS custom properties, iOS UIColor, Android textColor) from a single source.
- **Component library (UI library)** — coded, reusable UI pieces at every scale: elements/atoms (buttons, icons), components/molecules (search form = input + button + icon), regions/organisms (navigation), and layouts.
- **Pattern library** — documented usage guidelines for each component: name, description, live example, code, and when to use.
- **Style guide / documentation site** — the living, authoritative reference built with the system itself so it stays current. Includes components, guidelines, and UX best practices.
- **Governance** — the team model, contribution process, review standards, and versioning strategy that keeps the system alive.

---

## 2. Foundations

### Color
- Use 1–3 primary brand colors. Add a separate interactive color (links + buttons) only when no primary works as one; using the same color for links and buttons helps users recognize interactive elements.
- Include neutrals (grays) for backgrounds and borders.
- Add semantic status colors: error, warning, success, info.
- Provide a slim set of tints and shades. Too many choices cause inconsistency; start lean and expand as genuine need arises.
- Every text/background pairing must pass WCAG contrast ratios. Run all combinations through a contrast checker before shipping.
- Avoid using color as the sole wayfinding mechanism — people with color blindness may not distinguish differences.

### Typography
- **Baseline size:** 16px (1rem). This is the browser default, aligns with 4-based metrics used by iOS and Android, and makes responsive math predictable. Always express it in `rem` for CSS.
- **Type scale:** derive heading sizes from a modular scale — a base number multiplied by a consistent ratio. This produces proportional, harmonious sizes.
- **Line-height (leading):** 1.4–1.5× the font size for body text; 1.5 is the WCAG recommendation. For headings, 1.125–1.25 works in most cases.
- **Typeface count:** keep to two — one for headings and body, one monospace for code. Add a second display font only when multiple brands require it.
- **Weight:** thin/light weights are only legible at large display sizes; avoid them at body size.
- **Responsiveness:** scale heading sizes up at larger viewports; prevent them from becoming too large on mobile.

### Spacing and Grid
- Use a **4-based scale** — values are multiples or divisors of 4 (4, 8, 12, 16, 24, 32, 48, 64 …). Both iOS and Android use this, standard icon formats use it, and the default font size aligns with it.
- For **horizontal spacing**, an 8-based scale works well (8dp between elements, 16dp for outer gutters — following Google's Android guidelines).
- For **vertical spacing**, a 12-based system is practical because 16px × 1.5 line-height = 24px, which is a multiple of 12.
- Avoid setting explicit widths and heights unless absolutely required; let elements flow to fill their container to ease responsive design.

### Iconography
- Establish icon guidelines before drawing: filled vs. outline, line weight, color count, standard sizes, and art boundary vs. outer boundary.
- Use SVG for scalability and responsive compatibility.
- Utility/action icons (bell, cog) may be solid and single-color; navigation icons may be more expressive. Decide the convention and document it.

### Elevation and Visual Form
- Standardize depth through z-index levels and shadow values (following Google Material's layering model is a solid reference).
- Treat border-radius, border width, gradients, and textures as token-driven values, not one-off decisions.

### Motion
- Motion guidelines belong in the design language. Define standard durations, easing curves, and which interaction types trigger animation.
- Motion should be systematized for consistency — the same interaction should feel the same everywhere in the product.

### Voice and Tone
- **Voice** is consistent personality; **tone** shifts with context (a success message vs. an error message).
- Write guidelines that cover both; store them in the design system documentation alongside components.
- Run an audit (interviews, mood boards) before writing guidelines; get cross-functional sign-off.
- Treat writing guidelines as a living document with scheduled reviews.

---

## 3. Component Design

### Anatomy
Every component is composed of design primitives (tokens) plus smaller sub-components. Keep components single-function where possible — focused components are more reusable. Complex components that serve only one use case should be built from smaller, composable pieces.

### States
Every interactive component must define and implement all relevant states:
- **Default** — resting state
- **Hover** — pointer over element
- **Focus** — keyboard or programmatic focus (must be visually distinct for accessibility)
- **Active / pressed** — during click or tap
- **Disabled** — unavailable; not interactive
- **Loading** — async action in progress
- **Error** — validation or system failure
- **Selected / checked** — toggle states where applicable

Document these states in the pattern library and use them as test fixtures.

### API and Props Naming
Components should expose props that map to their semantic purpose, not their visual implementation. Name props after what they mean (`variant="destructive"` not `color="red"`). Follow consistent patterns across components (`isDisabled`, `onChange`, `size`, `variant`). Avoid leaking internal implementation details into the public API.

### Composition
Build components to be modular (self-contained, no unmanaged cross-component dependencies), composable (can be combined to form new patterns), generic (handles multiple use cases), and flexible (can be extended). Never duplicate a component to avoid a breaking change; version the system instead.

### Accessibility (Built-in)
- Build keyboard navigation and screen-reader semantics into every component from the start, not retrofitted after.
- Use semantic HTML elements; layer ARIA attributes only when semantic HTML cannot express the role.
- Always associate form fields with labels.
- Provide `alt` text on all meaningful images.
- Ensure text sizes are legible (16px+ for body).
- Test with keyboard-only navigation and assistive technology.
- Run automated accessibility audits as part of CI.
- Accessibility built into the design system relieves individual product teams from having to solve it themselves.

---

## 4. Design Token Naming and Tiers

Organize tokens in two tiers:

**Tier 1 — Primitives (raw values):**
Name by value, not purpose. Examples: `color-blue-500`, `space-4`, `font-size-16`, `radius-4`. These are the building blocks.

**Tier 2 — Semantic tokens (purpose-mapped):**
Name by role. Reference a primitive value. Examples: `color-action` → `color-blue-500`; `space-component-gap` → `space-4`; `color-error` → `color-red-600`. Semantic tokens are what components and product code consume — changing a semantic token propagates everywhere it is used.

**Token structure for code:**
- In CSS: use custom properties on `:root` for primitives, semantic properties for component consumption.
- In Tailwind: extend `theme` with semantic keys that resolve to primitive values.
- In JS/TS component APIs: derive prop values from semantic tokens, never hardcoded hex strings.
- Cross-platform: define tokens in a shared JSON/YAML format and compile to platform-specific output.

---

## 5. Building, Maintaining, Versioning, Governance, and Adoption

### Repository Structure
Keep the design system in its own repository, separate from product codebases. Co-locate every component's CSS, JavaScript, templates, and documentation in the same directory. This enforces isolation, enables versioned releases, and forces components to be context-agnostic.

### Versioning
Use **semantic versioning** (semver): `major.minor.patch`.
- **Patch** — backwards-compatible bug fixes.
- **Minor** — new backwards-compatible functionality.
- **Major** — breaking changes.

Consider module-level versioning (a separate version per component package) in addition to a system-level version. This lets consuming teams upgrade selectively, reducing upgrade friction and encouraging incremental adoption. Publish release notes for every version.

### Governance / Team Models
Three models exist: **solitary** (one person — fast but becomes a bottleneck), **centralized** (dedicated team — well-maintained), **federated** (cross-team contributors — highest buy-in). A hybrid of centralized + federated scales best in larger organizations. Treat the design system as a product with ongoing staffing, not a one-time project.

### Adoption
- Use pilot projects to test new components: pick projects with common components, an available champion, and achievable scope.
- Provide sandbox environments where teams can prototype without writing new CSS — the best way to show value is hands-on.
- Comment on pull requests that touch UI patterns to redirect contributors toward the system.
- Automate feedback via bots that flag hardcoded values or outdated class usage.
- Respond quickly to support requests. Speed of response directly influences adoption sentiment.
- If it isn't documented, it doesn't exist — treat documentation as the product.

### Measuring Success
Track component adoption across products. Connect usage metrics to UX research and performance data. Run qualitative sessions with contributors, early adopters, and product managers periodically to surface documentation gaps and usability problems. Hold retrospectives after major releases.

---

## 6. Concrete Imperatives for Agents

**When building:**
1. Define all tokens as CSS custom properties; never hardcode hex, px, or magic number values directly in component styles.
2. Base the spacing scale on multiples of 4; default body font to 16px / 1rem.
3. Set body line-height to 1.5; heading line-height to 1.25.
4. Every component must implement all required states (default through error) before being considered complete.
5. Write semantic tokens that alias primitives; components consume semantic tokens only.
6. Namespace CSS classes with a short prefix (e.g. `.ds-`) when coexisting with legacy styles.
7. Co-locate documentation (README or MDX) with the component source file.

**When extending:**
8. Bump the semantic token only; do not change primitives for a theming requirement — create a new semantic token or override at theme level.
9. When a breaking change is required, increment the major version and publish a migration guide — never duplicate the component with a suffix like `Button2`.
10. Keep components modular: if a component requires another at import time, that dependency must be explicit and managed.

**Anti-patterns to avoid:**
- Duplicating components to avoid a breaking change.
- Separating documentation from component code (documentation will drift and rot).
- Setting widths and heights on components that should be container-relative.
- Using color as the sole differentiator for state or meaning.
- Using thin/light font weights at body size.
- Over-specifying CSS (high specificity, global selectors) in component styles.
- Skipping disabled and error states in the initial build.

---

## 7. Review Checklist

Before merging a new or changed component:

- [ ] All token values come from the semantic token layer; no hardcoded colors, spacing, or sizes.
- [ ] All required states (default, hover, focus, active, disabled, error) are implemented and visually distinct.
- [ ] Focus state is visible and meets WCAG 2.4.7.
- [ ] Text/background contrast passes WCAG AA (4.5:1 for normal text, 3:1 for large text).
- [ ] Component is keyboard navigable without a mouse.
- [ ] Form fields have associated labels; images have alt text.
- [ ] Component is modular — no undeclared cross-component dependencies.
- [ ] Props follow consistent naming conventions across the system.
- [ ] Documentation (description, states, usage guidance, code example) is co-located and current.
- [ ] Semver has been bumped appropriately; breaking changes are documented in release notes.
- [ ] Visual regression tests pass; new test fixtures added for any new states.
- [ ] Automated accessibility audit passes (no blocking violations).
