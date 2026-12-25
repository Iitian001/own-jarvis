---
about: An ambiguous problem needing empathise → test
---

# Design Thinking Process — Agent Reference

Distilled from *Design Thinking Handbook* (InVisionApp / d.school framework). Covers the five stages, key methods per stage, how an agent should apply a lightweight version before building UI, and a checklist.

---

## The Five-Stage Framework

Stanford's d.school frames design thinking as five stages that alternate between generative (flaring outward to generate options) and selective (focusing down to a chosen direction) moves. The process is not strictly linear — stages loop back on each other as new evidence appears.

**Flare / Focus rhythm.**
- Empathize → generates raw insight (flare).
- Define → narrows to a point of view (focus).
- Ideate → generates many solution concepts (flare).
- Prototype → narrows to buildable experiments (focus).
- Test → generates new insight that refines the point of view (flare/loop).

---

## Stage 1: Empathize

**What it is.** Immersing yourself in the lived experience of users to uncover needs they cannot always articulate. The goal is to displace your own assumptions with direct observation and genuine understanding of what users feel, do, and face.

**Core insight.** Problems that look solvable from the inside often turn out to be misframed. The Embrace infant warmer team initially assumed they needed a cheaper incubator; field observation revealed the product needed to work in homes, not hospitals. IDEO's Bank of America research revealed that financially stressed mothers already rounded up checkbook entries — an insight that would never have emerged from a survey alone.

**Methods.**
- **Ethnographic observation.** Spend time where users actually work and live. Watch behavior without steering it.
- **User interviews.** 20–30-minute conversations focused on context, workflow, and emotional state — not feature preferences. Recruit from existing customer data (recently signed up, recently churned, power users, edge cases). Watch for emotional signals: raised voice, leaning forward, profanity used to emphasize a point.
- **Camera studies.** Ask users to photograph their environment over a period of days. Provides access to context you cannot visit in person.
- **Minimum viable ethnography.** For time-constrained work: a few targeted interviews conducted within days, combined with observation of session recordings or existing analytics. Enough to replace assumptions with real context.
- **Existing data mining.** Talk to sales, customer support, and data science teams. Research is often already being done in the organization but not reaching design teams.
- **Extreme users.** People at the edges — heavy users, non-users, users in unusual contexts — often reveal needs that typical users do not voice. IDEO used extreme users (people living paycheck to paycheck) to design a product that ultimately served 12.3 million customers.

**Agent application (lightweight version).**
Before designing any screen: state the user group, the context in which they encounter the problem, and the emotional state they are likely in at that moment. If you have no direct user research, explicitly name that gap. Use whatever secondhand signals are available (support tickets, app store reviews, analytics patterns) and treat them as weak evidence to be validated, not confirmed facts.

Questions to ask before proceeding:
- Who specifically is this for? Not a demographic category — a person with a situation, goal, and constraint.
- What is the user trying to do just before they encounter this screen?
- What would frustrate or confuse them in this moment?
- What do they already know, and what will they have to learn?

---

## Stage 2: Define

**What it is.** Synthesizing empathy findings into a focused, actionable problem statement — called a Point of View (POV) — that reframes the problem in a way that opens up better solution spaces.

**Core insight.** How a problem is framed determines which solutions are visible. Netflix reframed from "rent DVDs by mail" to "access new and entertaining content at the user's own pace and share it with friends" — which opened the door to streaming, original content, and social discovery. GE Healthcare reframed from "children who need MRI scans are uncooperative" to "we can capitalize on a child's imagination to transform a scary procedure into an adventure" — which led to themed scanner rooms that dropped sedation rates from 80% to fractions of one percent.

**POV structure (d.school Madlib format).**
A good POV contains three elements:
1. **Who is your user?** Specific, with as much observed detail as possible.
2. **What is their deep, unmet need?** Not a surface request — the underlying tension.
3. **Why is this insightful?** What did your empathy research reveal that is not obvious?

The GE Healthcare POV: *We met scared families trying not to fall apart during the hospital visit. We were amazed to realize that 80% of children between 3 and 8 years old must be sedated to be scanned. It would change the world if we could use a child's imagination to transform the radiology experience into a positive adventure.*

**What a good POV should do.**
- Provide focus and frame the problem without prescribing the solution.
- Fuel "How Might We" (HMW) brainstorm prompts.
- Provide a reference for evaluating competing ideas.
- Save you from trying to design for everyone at once.
- Allow you to revisit and reformulate it as you learn.

**How Might We (HMW) questions.** Convert each element of the POV into an open-ended design question beginning with "How might we..." These become the briefs for the ideation stage. For the GE POV: *How might we make the MRI scanner feel like a space for imagination?* or *How might we reduce anxiety before the appointment even starts?*

**Agent application (lightweight version).**
Before designing a flow: write a one-sentence POV in the format *[User type] needs [unmet need] because [insight from research].* Then generate two to three HMW questions from it. Use the HMW questions as the brief for each screen section. If the POV cannot be written from available information, that is a signal that the empathy stage was skipped.

Artifact to produce: a written POV + two to three HMW questions. This takes five minutes and prevents designing toward the wrong outcome.

---

## Stage 3: Ideate

**What it is.** Generating a large quantity of diverse solution concepts before selecting any to develop further. The goal is to map the conceptual landscape — including obvious, silly, and unexpected ideas — before committing to a direction.

**Core insight.** The value of ideation is not the discovery of a single correct answer. It is building shared mental context across the team, surfacing the range of approaches, and seeding everyone's thinking before prototyping begins. Good ideas tend to emerge from the cross-pollination of many ideas, not from one brainstorm session directly.

**Methods.**
- **Structured brainstorm.** Facilitator-led session with two core rules: defer judgment and reach for quantity. Additional rules: build on others' ideas ("Yes, and..."), be visual, headline ideas as they appear, stay on topic. 15–20 minutes per topic works well.
- **Individual ideation before group discussion.** IDEO's current preferred approach: 5 minutes of individual heads-down ideation, then share and continue. Prevents the first few ideas from anchoring the whole session.
- **6-8-5 sketching.** Each person generates 6–8 rough concepts in 5 minutes, working independently. Groups compare afterward. This is faster and produces more diverse output than group sketching on a shared whiteboard.
- **Mindmapping.** Useful for solo ideation. Write the problem in the center, generate connections, let each connection spawn new nodes. Move from obvious to unexpected. Continue until the page is full.
- **Silent voting.** After generating ideas, participants use colored sticky dots to mark favorites across multiple criteria: easiest to implement, most delightful, biggest long shot. Voting before discussion prevents vocal participants from anchoring the group.

**Narrowing without discarding.**
Do not eliminate ideas immediately because they seem impractical. Impractical ideas sometimes contain the kernel of a viable approach. Vote across multiple criteria so that the safest option does not automatically win, and carry several candidates into prototyping.

**Agent application (lightweight version).**
For any screen or flow, generate at least three structurally different approaches to the layout or interaction model before choosing one. Name each approach. Apply the HMW questions from the Define stage as filters: which approach best addresses the core user need? Which creates the least friction given the user's context and emotional state?

---

## Stage 4: Prototype

**What it is.** Building fast, low-cost representations of ideas to answer specific questions. A prototype is not a finished product and should not be treated as one. Its only purpose is to answer the question at hand with the minimum investment of time.

**Core insight.** Feynman's approach — distill complex problems into their simplest form, then simulate with the minimum viable experiment — is the right model for prototyping. Build the simplest thing that can answer the question. If the question is about navigation structure, a rough sketch answers it. If the question is about animation behavior, an interactive prototype answers it. Match fidelity to the question.

**Methods.**
- **Timeboxed prototype.** Set an hour and build two to three variations of the most uncertain part of the experience. Use this to test with the team before committing to higher fidelity.
- **Paper prototypes.** For flow and structure questions early in the process. Fast to build, easy to modify, non-threatening to present.
- **Wizard of Oz.** Use a human performing the back-end behavior manually so the front-end can be tested before the infrastructure exists. Useful for AI features, complex automation, and recommendation systems.
- **Prototype to decide.** When the team disagrees about direction, build both options and test with users rather than arguing from conviction.
- **Fidelity escalation.** Move from low-fidelity (sketch) to medium-fidelity (interactive wireframe) to high-fidelity (near-production) as questions become more specific. Uber's driver app redesign followed this sequence: sketches for structure, interactive prototypes for navigation, early builds for animation and feedback behavior.

**Prototype discipline.**
A good prototype answers the specific questions it was built to answer. It is not a showcase of design skill. The goal is to create conditions where honest user reactions are observable — which requires that the prototype feel real enough to use naturally, but not so precious that the team resists changing it.

**Agent application (lightweight version).**
Before treating any design as final: state what question it is designed to answer. Identify the two or three highest-uncertainty elements of the design (new interaction patterns, unfamiliar navigation structures, information hierarchy) and confirm they are testable in the current form. Prioritize prototyping the parts you are least confident about.

---

## Stage 5: Test

**What it is.** Putting prototypes in front of real users, observing natural behavior, and using the results to refine the POV, correct the prototype, and improve the next iteration. Testing is not validation — it is learning.

**Core insight.** "Prototype as if you know you're right, but test as if you know you're wrong." Testing early prevents attachment to ideas that do not serve users. SoulCycle's app was tested on riders at the studio before formal sessions; the real-world context — time pressure, unstable network, booking urgency — revealed friction that controlled testing would not have shown.

**Methods and practices.**
- **In-context testing.** Test where users will actually use the product when possible. Context surfaces constraints that a conference room cannot replicate.
- **Think-aloud protocol.** Ask users to narrate their experience as they go. Do not guide or explain. Watch for confusion, hesitation, and surprise.
- **Multiple prototypes in one session.** Presenting two or three versions gives users comparative language and richer reactions.
- **Synthesis session.** After testing, gather the team to review recordings together, pull direct quotes and observations onto sticky notes, and group patterns. Look for where observations support or contradict the original POV.
- **5-user threshold.** Test with 5 users per round to identify the majority of usability problems. Run iterative rounds after refinement rather than testing more users in one pass.
- **Remote testing.** When in-person testing is not feasible, use screen-sharing with voice chat and session recording software. The setup cost is low and the signal is comparable to in-person for most interface questions.

**Agent application (lightweight version).**
After presenting a design for review, explicitly list what you do not know and what a brief test would reveal. For screens with new interaction patterns or unfamiliar information hierarchies, propose specific test scenarios: *Give the user this goal and observe whether they can complete it without guidance.*

---

## Lightweight Design Thinking Checklist for Agents

Before starting any screen or flow:

- [ ] Is there a named user with a specific situation and unmet need? (Empathize)
- [ ] Is there a written POV that explains the deep need and the insight behind it? (Define)
- [ ] Are there two or more HMW questions derived from the POV? (Define)
- [ ] Were at least three structurally different approaches considered before one was chosen? (Ideate)
- [ ] Is the current design fidelity matched to the questions being asked — not higher? (Prototype)
- [ ] Have the highest-uncertainty elements of the design been identified? (Prototype)
- [ ] Is there a plan to test with real users before this design is treated as final? (Test)
- [ ] After any testing, was the POV revisited in light of what was observed? (Iterate)

**Signs that a step was skipped.**
- A design exists but no user or situation was named → Empathize was skipped.
- Only one layout concept was produced → Ideate was compressed.
- The design is being presented at high fidelity with no prior feedback → Prototype stage was used for execution rather than learning.
- Design is being handed off to engineering with no test results → Test was deferred until too late.
