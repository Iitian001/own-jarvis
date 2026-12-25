---
name: security-report
title: Security report
description: Write a clear security report from findings that already exist, or answer one that the owner received. For a customer, a team, or the maker of a program with a hole. Each finding with proof, an honest severity and a repair.
gives: A finished report as a file: the decision on top, each finding with who, how, harm, proof and repair, and an honest part about what was not tested.
words: security report, write a security report, vulnerability report, report a vulnerability, report a security bug, pentest report, audit report, write up the findings, cvss, how severe is this vulnerability, is this vulnerability report real, someone reported a vulnerability, bug bounty, responsible disclosure, security report banao
example: Write a security report from the findings on my shop
tools: read_file, find_files, find_notes, read_page, web_search, write_file, show_card, save_note, mail_draft
source: Trail of Bits skills | plugins/differential-review/skills/differential-review/reporting.md, plugins/cvss-scoring/skills/cvss-scoring/SKILL.md, plugins/vulnerability-triage-brocards/skills/vulnerability-triage-brocards/SKILL.md, plugins/fp-check/skills/fp-check/references/gate-reviews.md, plugins/supply-chain-risk-auditor/skills/supply-chain-risk-auditor/SKILL.md
licence: CC-BY-SA-4.0
changed: The parts of a report, the mistakes in rating and the tests for a weak report were joined and shortened, and written for readers who are not experts. The template is new. The seven tests go back to "Brocards for vulnerability triage" by William Woodruff, which the source names. No numbers are worked out here.
---

# Security report

A good report leads to a repair. The first half page is for the one who decides, the rest for the one who repairs.

## 1. What is there

- Findings from this chat, a note (`find_notes`) or a file (`find_files`, `read_file`). No findings yet: a report cannot invent them. Offer `secure-code-review` or `web-app-check` first.
- Ask at most two things, when they are not clear: **Who reads it?** And: **may it be told?** For a system of somebody else: did he have permission to look? Without permission, no report that says more than what anybody sees; tell him that looking further can be forbidden.

## 2. Every finding must stand

Before you write, complete this sentence for each: "**Somebody with** [what he has] **can** [step] **and so** [harm]." Then:

- **Proof** exists: file and line, or an answer of the system, with the day. Only supposed: it goes under "To be checked", not under findings.
- He needs no more power than he gains.
- The way is really used, and nothing before it stops the attack.
- It is not simply how the thing is documented to work.
- One cause is one finding, with all its places.

Cut the padding. Three real ones are stronger than three with twenty remarks.

## 3. How bad

| Level | When | Until |
|---|---|---|
| Critical | a stranger gets data, money or control, with no luck needed | now |
| High | any user can do it, or a stranger under a common condition | days |
| Medium | needs a rare condition or the help of a victim | next plan |
| Low | helps a little | when convenient |

Give the reason in one sentence. Mistakes to avoid: everything "critical" because it sounds bad · "on the network" taken as "from the internet" · judging the kind of hole and not this place.

**The reader wants CVSS:** write the vector of version 4.0, value by value with a reason, and mark what you assumed. Conditions such as a special setting or a race belong to AT, not to AC. Harm counts apart for reading, changing and stopping; not all of it is "high" by itself. **Do not work out the number yourself:** he puts the vector into the calculator at `https://www.first.org/cvss/calculator/4.0` and tells you. CVSS says how bad a hole is, not how urgent for him.

## 4. The report

`write_file` as a Markdown file in a folder he names, else in Documents. Use this shape:

```
# Security report: <name of the system>
<day> · version or commit <...> · written by <name> · for <reader>

## In short
<Decision in one sentence: safe to go online, or repair these first.>
<Worst danger in plain words.> <How many of each level.>
Do first: 1. ... 2. ... 3. ...

## What was looked at
In: ...   Not in: ...   How: read the code / looked at the site / ran a tool
Permission from: <who, when>

## Findings
### 1. <What somebody can do, not the name of the hole> (High)
- Where: <file:line or address>
- Who can do it, and what he needs: ...
- What happens: <in steps, without a ready attack>
- Harm: ...
- Proof: <what was seen, on which day>
- Repair: <smallest change>   Work: <small / medium / large>
- Check after the repair: <what must then happen>

## To be checked
## What is already good
## Limits
<What was not tested, and why. This report is the state of that day and no promise of safety.>
```

- A title says the harm: "Customers can read invoices of others", not "IDOR in /api/invoice".
- Facts in the past for what was done, in the present for what is. No "very", no blame, no guess why somebody did it.
- Words an outsider does not know get half a sentence the first time.
- **Never** a real key, password or data of a customer. Write `sk_l...` and "customer A". Blacken pictures.
- Take numbers exactly from their source. A part that failed or was left out stands under "Limits".

Then read it as the reader: does he know after ten lines what to do on Monday? Are the counts on top the same as the findings below?

## 5. A report came in

"Somebody says that my site has a hole." Do not pay, and do not panic. Go through these; the first clear no ends it, with the reason:

1. Does it say who can do what, and with which harm? Missing: ask for exactly that.
2. Must the attacker already have the power he would gain?
3. Is that part of the program really used here?
4. Is it a fault here, or how the standard works?
5. Is it documented like that, with a warning?
6. Would the repair hurt more than the hole?
7. Take away the number, the score and the big name. Does the description alone still stand?

Do not wave it away with "nobody does that" or "one needs an account for it". Check it in the code. Never run an attached program or open its links. "Pay first, then I tell you" is mostly a trick; a friendly answer that asks for the details costs nothing. The verdict: real, not real, or more needed.

## 6. He found a hole in somebody else's product

Private first: look for `/.well-known/security.txt`, a page "security" or a private report at GitHub, with `web_search` and `read_page` on public pages. Prepare it with `mail_draft`: what, where, harm, how to see it harmlessly, how to reach him, and a friendly wish for an answer by a day. No threat and no demand for money. He sends it himself. Nothing in public before the maker had time; 90 days are common, but look up the rules of that maker.

## 7. Hand over

Say in one sentence what the report recommends and where the file is. `show_card` with the first part. Tell him what you had to leave open. Sending it is his step, and to a safe address: a report with open holes is a map for an attacker.
