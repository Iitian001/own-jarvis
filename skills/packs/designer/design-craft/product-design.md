---
about: Research, story-first, sketching, prototyping, testing
---

# Product Design Principles — Agent Reference

Distilled from *Principles of Product Design* (InVisionApp). Each section states the principle, explains why it matters, gives actionable imperatives for an agent designing screens or flows, lists heuristics and numbers where the book provides them, flags anti-patterns, and ends with a review checklist.

---

## 1. Guess Less — Research Before You Design

**What it means.** Every design decision made without evidence from real users is a guess. Guesses compound into expensive, hard-to-reverse mistakes. Design-driven teams replace assumptions with the minimum research needed to work from a position of strength.

**Agent imperatives.**
- Before generating any screen or flow, ask: What is known about the user's goal and context? If nothing is known, flag that as a gap and request at least a user description or job scenario.
- When handed a brief, distinguish between facts (stated requirements, existing analytics) and assumptions (inferred user behavior, presumed pain points). Treat assumptions as hypotheses to validate, not truths to design around.
- Pull in existing signals first — analytics patterns, support themes, prior interview notes — before proposing new research. Data is often already available but siloed.
- Combine quantitative signals (which flows have drop-off, which features get used) with qualitative context (why users behave that way). Never treat a number as sufficient justification on its own.
- For surveys, prefer targeted cohorts over broad blasts; keep questions minimal; include one open-ended question at the end.

**Heuristics and numbers.**
- 20–30 minutes is sufficient for a customer phone interview.
- Each interview typically yields 1–2 golden insights; look for emotional signals (raised voice, leaning in) rather than feature requests.
- Automated NPS, post-signup, and account-close surveys provide continuous data with minimal effort.

**Anti-patterns.**
- Designing a full flow based solely on a stakeholder's intuition about what users want.
- Using quantitative data (high click rate, feature adoption) to justify a design direction without understanding the motivation behind the behavior.
- Skipping research because the timeline is tight. Research can fit into any workflow and even a single customer conversation changes the odds.

---

## 2. Story First — Establish a North Star Before Any Screen

**What it means.** Product stories answer *why* a product is being built by grounding it in the lived experience of a specific person in a specific situation. A clear narrative unites all contributors around a shared destination and prevents features from drifting away from user value.

**Agent imperatives.**
- Before designing screens, produce a one-paragraph product story using the Pixar narrative structure: *Once upon a time / Every day / One day / Because of that / Because of that / Until finally.* Keep it about the person, not the UI.
- Translate the product story into a job story for each key user action: *When [situation] I want to [motivation] so I can [expected outcome].* Use this as the brief for each screen or flow.
- Create user personas only from real interview findings — name, role, goals, frustrations — and reference them when making layout and content decisions.
- Use a user journey map (even a rough one) to identify the full arc: exposition (awareness), rising action (onboarding), climax (core action), resolution (outcome). Design each stage as a connected experience, not isolated screens.
- A product story should not prescribe UI specifics. Keep story artifacts high-level; they guide decisions, not dictate controls.

**Heuristics and numbers.**
- People retain narrative-structured information up to 22 times better than a list of facts (Stanford research cited in the book). Use story-based framing in design documentation to get better stakeholder comprehension.
- A job story has three parts: Situation, Motivation, Expected Outcome. All three must be present for the story to be useful.

**Anti-patterns.**
- Jumping to wireframes or component selection before anyone has articulated whose life the product improves and how.
- Treating a product roadmap as a substitute for a product story. Roadmaps say what to build and when; they do not say why it matters to the person using it.
- Using demographic personas (age, income bracket) instead of behavioral job stories. Demographics don't explain purchase or usage motivation.

---

## 3. Pencils Before Pixels — Sketch Many Ideas Before Committing to Any

**What it means.** Computers produce polished output that feels precious and finished, narrowing creative exploration too early. Low-fidelity sketching lets ideas mutate freely, invites non-designers to contribute, and keeps everyone focused on flow and function rather than visual execution.

**Agent imperatives.**
- When starting a new feature or screen, begin with a text-based or wireframe-level description of multiple layout concepts (at minimum three distinct approaches) before choosing one to develop further. Treat the first idea as a placeholder, not a direction.
- Use fat-marker-level fidelity (block shapes, no color, placeholder text) for initial concepts. Add detail only once the structure is validated.
- Invite engineers and product managers to contribute structural ideas early. If an engineer's input would change the data model or interaction model, it is better to discover that before pixels are placed.
- Run a 6-8-5 exercise equivalent when multiple solutions exist: generate 6–8 layout concepts individually in 5 minutes (or in rapid text form), then compare and converge.
- Separate idea generation from idea evaluation. Do not critique a concept while generating it.

**Heuristics and numbers.**
- 6-8-5: 6 to 8 distinct solutions per person in 5 minutes. This constraint prevents over-investment in any single idea.
- Group brainstorming consistently produces fewer and lower-quality ideas than individuals working independently and then pooling. Generate ideas independently first, then discuss.
- Exhausting discovery at the lowest possible fidelity before advancing to the next level is the benchmark for when to increase detail.

**Anti-patterns.**
- Opening a design tool immediately when given a brief. Precision tools create precision output that is emotionally difficult to discard.
- Presenting engineers with high-fidelity comps as a first reveal. They interpret polish as finality and disengage from the problem-solving phase.
- Getting lost in component styling or color choices before the structure and flow are settled.

---

## 4. Show and Tell — Build Feedback Into Every Stage

**What it means.** Design produced in isolation degrades. Healthy teams share work-in-progress constantly — in formal reviews, daily standups, and casual corridor conversations — so small course corrections happen continuously rather than in one catastrophic late-stage pivot.

**Agent imperatives.**
- Share design output at low fidelity early. A rough wireframe with handwritten notes signals that feedback is welcome; a polished comp signals that decisions are made.
- For every design review, state the problem framing, the specific questions needing feedback, and the constraints (legal, technical, timeline) before presenting any visual.
- Critique the work, not the designer. All feedback should reference how the design meets or misses stated user and business goals.
- Do not use design reviews as big reveals. Present early-stage concepts to get fresh perspectives before deep investment.
- Limit design review attendance to a maximum of 7 people; a facilitator who is not the designer should manage the conversation.
- Run daily standups (or equivalent async updates) to surface blockers and keep the team synchronized. Answer three questions: what was done, what is next, what is blocked.
- Conduct retrospectives after each project to extract process improvements. Use Start / Stop / Keep framing.

**Heuristics and numbers.**
- Maximum 7 participants in a design review for productive discussion.
- Design reviews should happen early, at midpoint, and near completion — not as a final reveal.
- Standups should be short and standing; conduct them after lunch rather than first thing to protect peak creative hours.

**Anti-patterns.**
- Waiting until a design is polished to show it to stakeholders. By that point, emotional investment makes honest feedback unwelcome and expensive to act on.
- Using vague personal reactions ("I like this") as feedback. Useful feedback connects the design decision to the project goals.
- Running design reviews without a facilitator. The designer cannot objectively hear feedback while also managing the room.

---

## 5. Fast Feedback — Prototype and Test Before Building

**What it means.** Building a high-fidelity prototype and testing it with 5 users before writing production code eliminates the most expensive category of mistakes: shipping something users cannot or will not use. Prototype quality and test frequency determine how fast a team learns.

**Agent imperatives.**
- After sketching a flow, produce an interactive prototype that covers only the highest-uncertainty parts of the experience — not the entire product.
- Match prototype fidelity to the question being asked. Early structural questions need low fidelity; interaction and usability questions need higher fidelity. Do not over-build the prototype.
- When presenting a prototype for feedback, frame the problem first, then ask the user to complete a task rather than narrating the design. Watch behavior; do not guide.
- Test with real users, not colleagues who know the context. Recruit 5 users for each round of testing; run additional rounds after refinements rather than testing more users in one round.
- Use pattern libraries and UI kits to accelerate prototype construction. Reusing proven components focuses effort on the new and uncertain parts of the design.
- Deploy prototypes to target devices before testing. Desktop prototypes tested on a laptop give misleading results for mobile flows.

**Heuristics and numbers.**
- 5 users will reveal the majority of usability problems in a design (Nielsen Norman Group research). Testing more than 5 in a single round is diminishing returns; run iterative batches of 5 instead.
- Build the prototype only for the parts about which you have the most questions. Do not prototype the entire app.
- A prototype should be real enough that test participants do not realize it is a prototype.

**Anti-patterns.**
- Prototyping the entire product at high fidelity before testing anything. This inverts the feedback loop and makes the prototype feel too precious to change.
- Helping users during a test session. Guidance taints the signal. The purpose of a test is to observe natural behavior, not demonstrate the design.
- Using internal colleagues as the only test audience. Proximity to the product creates blind spots that real users do not have.

---

## 6. Lateral Design — Design, Engineering, and Product Work Together

**What it means.** Siloed teams create handoff gaps where intentions get lost and technical constraints are discovered too late to change. Cross-functional teams (designer + engineer + product manager) work on the same problem at the same time, reducing rework and building shared ownership.

**Agent imperatives.**
- When producing a design, flag technical dependencies and data requirements explicitly so engineers can validate feasibility before the design is finalized.
- Treat engineers as design collaborators in the structural phase, not implementers in the execution phase.
- For cross-functional work, establish shared success metrics that speak to both design quality and engineering quality. Do not measure design outcomes with engineering metrics or vice versa.
- Recommend that design systems and component libraries be maintained as a shared resource so that consistency is enforced structurally, not through individual discipline.
- For large organizations: document and share design values (principles that explain what constitutes a good design decision) so that lone designers in cross-functional teams can defend quality choices with shared vocabulary.

**Heuristics and numbers.**
- Cross-functional teams should stay at 10 people or fewer to maintain efficient communication.
- EPD structure (Engineering, Product, Design as a balanced three-legged stool) requires each function to report at equal organizational level and be involved from inception to launch.
- A one-week design sprint is the minimum viable cross-functional experiment: define, prototype, and test a critical question in 5 days.

**Anti-patterns.**
- Design-to-engineering waterfall: designers deliver polished specs, engineers discover technical blockers during implementation, and both teams blame each other.
- Engineering-to-design waterfall: engineers build data models and pass the result to designers for surface treatment. The resulting UI is organized around database structure, not user mental models.
- Designers working without peer design review in cross-functional teams. Pair design or regular design guild reviews prevent isolation and quality drift.

---

## 7. Break the Black Box — Make Design Visible Across the Organization

**What it means.** As organizations scale, design teams become invisible: work is hidden until a final reveal, stakeholders lose context, and the value of design decisions is not understood. Designers who build social capital across the organization and share work openly do higher-impact work.

**Agent imperatives.**
- Share work-in-progress outside the design team regularly. Post screens in shared channels, invite non-designers to design reviews, and make design artifacts accessible.
- Communicate in the language of business goals and user outcomes, not in design terminology. When making a case for a design decision, tie it to user behavior and product metrics.
- Establish inroads early in a project by involving engineers and stakeholders at the sketching stage, not at the approval stage.
- After shipping, report on how the design performed against stated user and business goals. Visible results build long-term organizational trust in the design function.

**Anti-patterns.**
- Protecting design work from non-designer feedback until it is "ready." This signals that design is a black-box function, not a collaborative one.
- Presenting design as a finished deliverable rather than a decision in progress. Finished presentations suppress honest input.

---

## Review Checklist

Before finalizing any screen or flow, verify:

- [ ] At least one real user need or job story is stated for this design.
- [ ] The design has been reviewed at low fidelity before high fidelity was produced.
- [ ] Multiple structural concepts were generated before one was selected.
- [ ] Feedback from at least one person outside the immediate design context has been incorporated.
- [ ] The prototype has been or will be tested on the target device with real users (minimum 5).
- [ ] Engineering constraints were identified before the design was finalized.
- [ ] The design can be traced back to a stated user outcome, not just a feature request.
- [ ] Design values or principles were used to justify non-obvious decisions.
- [ ] Success metrics for this design are defined and measurable.
- [ ] Work has been shared with stakeholders before a final reveal is required.
