---
about: Persona, onboarding, delight, trust and fear, outage copy
---

# Designing for Emotion — Skill Distillation
Source: Aarron Walter, *Designing for Emotion* (2nd ed., 2020)

---

## Core Frameworks and Models

**Hierarchy of User Needs (remapped from Maslow)**
Interfaces must be functional, then reliable, then usable — and only then pleasurable. Emotional design lives at the top tier. Meeting only the lower three levels is the minimum bar, not the goal. An MVP must be a vertical slice of all four layers, not just the bottom three.

**The Emotional Design Principle**
People will forgive shortcomings, follow your lead, and advocate for your product if you recognize and respond to their emotional state. Recognition of emotion — not necessarily resolution of it — is what earns trust and loyalty.

**Design Persona**
A document that defines the brand's personality as if it were a person: brand name, overview, a representative image, 5–7 defining traits plus one to actively avoid, voice description with copy examples across situations, visual lexicon (color, type, style), and engagement methods. Guides every pixel, paragraph, and process. Without it, teams produce inconsistent emotional signals.

**Baby-Face Bias**
Faces with large eyes, small noses, and pronounced foreheads trigger warmth and trust responses. Rounded shapes and characters with exaggerated proportions exploit this same instinct. Use mascots, rounded UI elements, and illustration styles that have these proportions to lower perceived risk.

**Contrast (Visual and Cognitive)**
The brain constantly scans for pattern breaks to evaluate threats and opportunities. Visual contrast draws attention to important elements. Cognitive contrast exploits memory of past experience to change behavior. Both are powerful — and both become noise when overused.

**Hick's Law / Cognitive Overload**
Decision time increases with the number of alternatives. Every additional navigation item, notification, or promotional element degrades task completion and information retention. Adding elements is never free; each one costs user cognitive budget.

**Aesthetic-Usability Effect**
Attractive interfaces actually work better. Positive emotional responses from visual beauty improve cognitive processing and problem-solving. Good aesthetics is not decoration — it is a functional property.

**The Peak-End Rule (Kahneman)**
People remember an experience primarily by its most emotionally intense moment and its ending — not by the average of all moments. A negative ending overrides a good experience; a positive peak near the end disproportionately shapes the whole memory. Place delight moments at the end of important task completions.

**Ownable Moments**
Specific points in a user journey where the emotional state changes — either rising or falling — and where a thoughtful, well-placed response (copy, animation, interaction) will have outsized impact. Identify these by mapping the customer journey; they require minimal effort to design but generate enormous emotional return.

**Customer Journey Map**
A team-built visualization of peaks and valleys in user satisfaction across the entire flow. Valleys indicate friction to fix; peaks indicate where emotional engagement will land best. Deploying delight in valleys — where users are frustrated — backfires.

**Design for Diversity (D4D) Framework (Gao & Mantin)**
Four questions: (1) What is the worst-case scenario and who bears it? (2) How do team member identities shape the design? (3) Who might we be excluding? (4) How do we engage those communities equitably? Run these at every design review.

**Empathy Map**
A fast (non-research-intensive) team exercise: a face in the center with zones for "think and feel," "see," "hear," "say and do," and bottom sections for "pains" and "gains." Surfaces the emotional and environmental context users bring to the product. Use after a few customer calls, before defining requirements.

**Trust Map**
A variant of the customer journey map that plots moments where trust is built or eroded for both sides of a two-party interaction. Identifies proactive trust-design opportunities and failure points before they occur.

**The Rosy Effect**
Memory is not a recording — it is a story. Over time, negative memories fade faster than positive ones. A strong emotional design foundation creates a reservoir of goodwill that makes temporary failures forgivable, because the aggregate positive memory outweighs a single bad incident.

---

## Actionable Rules for UI Code and Copy

**Personality and voice**
- Write all interface copy with contractions ("don't" not "do not") unless the brand is formally serious.
- Define 5–7 personality traits and one anti-trait in a design persona before writing a single line of copy or choosing a UI style.
- Match tone to context: use warmth during task completion, plain-spoken clarity during errors, and human acknowledgment during sensitive inputs (death, illness, financial loss).
- Never sacrifice clarity for cleverness in copy. If a joke requires extra sentences to set up, cut it.

**Microcopy and empty states**
- Write empty states as invitations, not absences: explain what will appear here and offer a clear first action.
- Label success states with celebration language tied to the user's accomplishment, not the system's action ("Your campaign is live!" not "Send complete").
- Use error messages that acknowledge what happened, explain the cause in plain language, and give the user a next step — never blame the user.
- On conversion pages, list the user's specific fears directly and address each one before the call-to-action. Enumerate objections; don't avoid them.

**Onboarding**
- Include at least one emotional peak moment in the MVP, positioned at the end of the first successful task completion.
- Use personality-consistent animation or illustration to reduce perceived complexity during onboarding. Abstract concepts become approachable through metaphor and character.
- Do not delay emotional design to a future iteration. First impressions determine whether users ever return; high churn follows a bare-bones launch.

**Delight and surprise**
- Use surprise by breaking expected visual or interaction patterns at a peak moment — the contrast sharpens attention and deepens memory encoding.
- Position surprise moments at the END of key task completions (sending a campaign, completing a purchase, finishing an onboarding step), not mid-flow.
- Animate celebration states: a brief interactive moment (like a high five animation) at a peak produces word-of-mouth and return sessions more reliably than any passive graphic.
- Use humor, rewards, and unlock mechanics to build habit loops in learning or progress-based flows. Lock advanced content and release it progressively; each unlock triggers dopamine reinforcement.

**Trust and fear**
- Surface credentials, certifications, and plain-language privacy/security explanations before asking for sensitive information — don't bury them in footnotes.
- When users encounter high-stakes decisions (financial, medical, identity-related), make the default view show the long-term positive trajectory, not the short-term volatile one.
- Demonstrate sophistication through design quality, not technical jargon. Showing, not telling, earns credibility.
- Publish honest, non-PR-filtered descriptions of challenges and shortcomings when appropriate. Transparency is a differentiator; most competitors present only confidence.

**Inclusive imagery and representation**
- Audit every human-facing illustration, photography, and icon set: ask who is absent. Represent multiple body types, skin tones, ages, genders, and abilities by default.
- Change default "white as neutral" skin tones in illustrations, icons, and hand visuals without waiting to be asked.
- Apply "All people can…" statements to your assumptions and find the breaks — those breaks identify excluded groups.

**Error recovery and outages**
- During a service failure: communicate swiftly, honestly, and in plain language. Update users regularly even when nothing has changed.
- Redirect negative attention: offer a contest, a creative challenge, or a free upgrade to shift the user's focus from frustration to engagement.
- Apologize clearly; never use passive-voice corporate deflection ("we're sorry for any inconvenience caused").
- After a major incident, follow up with something that reaffirms the relationship.

**Contrast and cognitive load**
- If everything on a page demands attention, nothing gets it. Audit each design for the number of competing high-contrast elements and reduce to only those that serve the user's primary task.
- Resist stakeholder requests to add more navigation, more promotions, or more content without quantifying the cognitive cost. Every addition increases decision time and reduces conversion.

---

## Anti-Patterns to Avoid

- **Delight-only thinking.** Designing purely for positive moments ignores fear, grief, uncertainty, and frustration — the most powerful emotional levers. Address the full emotional range.
- **Humor in the valley.** Injecting personality or wit when users are frustrated (search failure, form error, slow load) reads as dismissive or tone-deaf.
- **Personality that blocks clarity.** Clever writing that requires extra sentences to reach the point. Any copy that is confusing because it prioritizes personality over function.
- **Boilerplate design.** Using framework defaults or template aesthetics with no differentiation. If your design is indistinguishable from competitors, users have no emotional reason to prefer you.
- **Emotional design deferred to post-MVP.** Shipping a bare-bones product with the intention of adding personality later almost never happens. Poor first impressions drive deletion; deleted apps rarely get second chances.
- **Manipulative contrast.** Using notifications, badges, and urgency cues to drive compulsive behavior that serves business metrics at the expense of user wellbeing.
- **Fear-ignoring copy.** Writing conversion pages as if the user has no hesitations. Skipping fears signals you don't understand your audience.
- **Confusing design as strategy.** Complexity and jargon that obscures fees, terms, or processes. Users detect this as manipulation, and it destroys trust.
- **Static or uniform representation.** Human figures, hands, and faces that default to one demographic as "neutral." This communicates exclusion to everyone outside that default.
- **Mascots doing too much.** A brand character should never deliver application feedback, error states, or statistical data. Use it sparingly, in peak celebration or brand moments only.

---

## Emotional Design Review Checklist

1. Does the interface meet functional, reliability, and usability standards *before* any personality layer is applied?
2. Does the product have a written design persona with named traits and one anti-trait?
3. Is the voice consistent with the persona across microcopy, error messages, empty states, and onboarding?
4. Have you mapped the customer journey and identified at least one peak moment positioned near the end of a critical task?
5. Is there a delight or surprise mechanism at that peak moment (animation, celebration copy, reward, unlock)?
6. Are fear and hesitation addressed directly on high-stakes pages (conversion, sign-up, sensitive data input)?
7. Does error copy acknowledge what happened, explain why, and offer a clear next step — without blaming the user?
8. During a failure state or outage, is there a clear, honest, human communication path?
9. Have you audited human-facing imagery (photos, illustrations, icons) for representation across demographics?
10. Is cognitive load assessed? Does reducing elements on this page improve task clarity?
11. Is personality used in proportion — present but not at the expense of function?
12. Are emotional design decisions present in the MVP, not deferred to a later sprint?
13. Has the team asked "who might we be excluding?" at least once during this design review?
14. Can you name a measurable metric (retention, task completion, social mentions, NPS) that this emotional design decision is intended to influence?
