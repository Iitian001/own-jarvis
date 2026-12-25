---
name: threat-model
title: Threat model
description: Think through who could attack an app, site or plan of the owner, what they would want, how they would get in and which few protections matter most. Best before building or before a big change; needs no code.
gives: One page with a small map, the five to eight most important dangers in order, a protection and a check for each, and the dangers he accepts on purpose.
words: threat model, threat modeling, threat modelling, who could attack my app, how could someone attack my app, how could someone hack my app, what could go wrong with security, attack surface, design it securely, security plan for my app, security of my idea, kaun hack kar sakta hai, app hack ho sakti hai kya, app hack ho sakta hai kya, can someone hack my app, could someone hack my app
example: Make a threat model for my booking app
tools: list_folder, find_files, read_file, look_at_project, show_card, save_note, use_skill
source: Trail of Bits skills | plugins/audit-context-building/skills/audit-context-building/SKILL.md, plugins/sharp-edges/skills/sharp-edges/SKILL.md, plugins/differential-review/skills/differential-review/adversarial.md, plugins/vulnerability-triage-brocards/skills/vulnerability-triage-brocards/SKILL.md, plugins/vulnerability-triage-brocards/skills/vulnerability-triage-brocards/references/brocards-detail.md
licence: CC-BY-SA-4.0
changed: The ideas "write down what is taken on faith", the kinds of attacker, the attack in steps and the rules for throwing out weak dangers were taken from four texts and joined into a talk with the owner. The six questions per part follow the well-known STRIDE list; the order of work and the page are new.
---

# Threat model

Forty dangers on a list help nobody. The aim is to find the few that would really hurt, and to decide about each one.

It is about systems of the owner, or ones he works for. It is thinking on paper: nothing is tried out on a running system.

## 1. Four things to know

Take them from what he already said, and from the code when there is some: `list_folder`, `read_file` for the readme and main files, or `look_at_project` for a large folder. Ask only for what is missing, **one question at a time**, at most four:

1. What does it do, and for whom?
2. What would be the worst day? (customer data on the internet, money gone, nobody can work, a lie in his name)
3. Who can reach it: everyone on the internet, only customers, only his own team, only this laptop?
4. Which outside services does it use: payment, mail, sign-in, hosting, AI?

He does not know an answer: write it down as open, and go on.

## 2. The map

Draw it in words, no more than about eight parts:

```
Visitor -> website -> server -> database
                      server -> payment service
Owner   -> admin page -> server
```

Mark every arrow where trust changes: from a stranger to the server, from a customer to an administrator, from another company to him. Dangers live on those arrows.

For each arrow write what the receiving side **takes on faith**: "the payment message really comes from the payment service", "the customer number belongs to the one who is signed in". Next to it: what makes that true? With code, name file and line. If nothing does, write "nothing found". These lines are the most valuable part of the work.

## 3. Go through the arrows

Six questions for each important arrow and store. One line each, skip what does not fit:

| Question | Example |
|---|---|
| Can somebody pretend to be another? | password guessed, forged message from the payment service |
| Can somebody change what he should not? | the price in the browser, another person's order |
| Can somebody deny what he did? | no record of who deleted it |
| Can somebody read what he should not? | order 124 instead of 123, a backup open to all |
| Can somebody stop it, or make it dear? | a form that sends a paid text message, ten thousand times |
| Can somebody get more rights? | a user makes himself administrator |

Think of four kinds of people, not only of the film hacker:

- the **stranger** with a program that tries every site on the internet
- the **customer** who changes a number in the address
- the **insider**: a helper who left and still has access, or a stolen laptop
- the **tired builder**: the owner himself, late at night, with one wrong setting or a bad package

With AI in the system: text from mails, pages or users can carry orders for the AI. What may the AI do without a person?

## 4. Throw out the weak ones

A danger stays only when this sentence is complete: "**Somebody with** [what he has] **does** [the step] **and so** [the harm]." Throw it out when:

- he must already have the power that he would gain
- the way does not exist in this system
- the protection would hurt more than the danger; then write it under "accepted"

## 5. Put them in order

For each: how bad (his worst day, painful, annoying) and how easy (any program can do it, needs an account, needs luck and skill). Bad and easy first. Keep five to eight. Give no percentages: nobody knows them.

For each one that stays:

- **The protection**, the smallest that works, and where it belongs. Prefer one that makes the mistake impossible over one that people must remember.
- **The check:** how he sees that it works. "Sign in as customer A, open an order of customer B, the answer must be no."
- **The decision:** do it now, do it before going online, or accept it. That is his decision. Recommend one, with a reason.

Things nearly every small system needs, if they are missing: a second step at sign-in for the administrator, rights checked on the server, a limit on tries and on costs, a backup that was once really restored, a record of who did what, updates, and a way to lock everybody out quickly.

## 6. Give it to him

Say the biggest danger and what to do about it, in two sentences. Then `show_card` with: the map · the dangers as a table (danger, how bad, protection, check, when) · accepted on purpose · open questions.

Say honestly: this comes from what he told you and the files you read. Name what you read and what you only heard. It shows where to look; it does not prove that the protections work.

Offer `save_note` as "Threat model: <name>". Next steps through `use_skill`: `secure-code-review` when code exists, `web-app-check` for a website. Do it again after a new way in, a new kind of user or a new outside service.
