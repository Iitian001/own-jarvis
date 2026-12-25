---
name: customer-talks
title: Customer talks
description: Prepares, practises and sorts talks with customers so that they show what people really do, not what is polite. Use before the first talks, when writing questions, or when there are notes from talks to understand.
gives: A list of people to ask, a short invitation, a page of questions for the talk, and afterwards a table of what was really said, by how many people, with the next step.
words: customer talks, prepare talk customers, how to talk to customers, talk to my customers about, customer interview, user interview, interview questions for customers, interview my users, customer discovery, what should I ask customers, questions for my customers, sort my interview notes, customer interview notes, what did my customers say, customer se baat, customer se kya puchu, grahak se kya puchu, grahak se baat, talk to my customers
example: Help me prepare for talking to customers about my tiffin service
tools: find_notes, save_note, read_file, mail_draft, create_event, remind, show_card, calculate, use_skill
source: gstack | office-hours/sections/phase-2a-startup-diagnostic.md, office-hours/sections/phase-2c-pivot-discovery.md
source: own text
licence: MIT
changed: From the source come the order of proof, watching instead of showing, a fixed number of talks in a fixed time and the test with a real price. The question page, the practice talk, the note form and the table at the end are own text from general practice.
---

# Customer talks

People are kind. Asked "would you use this?", they say yes and mean "I like you". So: ask about what they did, not what they would do, and speak about the idea last or never.

Find out where he is: **preparing** (steps 1 to 3), **about to talk** (step 4), or **has notes** (steps 5 and 6). Start there.

## 1. What has to be learned

Ask: "What do you believe about these people that would hurt most if it were wrong?" Take at most three such beliefs. Every question of the talk serves one of them; what he only finds interesting is left out.

## 2. Whom, and how many

- One kind of person per round. "Shop owners with 2 to 5 staff who order by phone", not "small companies". Mixed groups give mixed answers, and nobody can tell why.
- People who had the problem in the last few weeks. Friends and family only to practise.
- Agree on a number and an end: for example ten talks in 14 days. The number is a working rule, not science; go on while new talks still bring surprises, stop when three in a row bring nothing new.
- Where to find them: people he knows who know one, places and groups where they meet, his own past customers. At the end of each talk: "Who else should I ask?"

**Invitation,** at most 60 words: why this person, what about, 20 minutes, that nothing is sold. That last part must then be true. Write it in his voice. He sends it himself, or you put it in his drafts with `mail_draft`. No mass mail: one person, one mail.

## 3. The question page

At most seven questions, in this order. Fit the words to his field:

1. "Tell me how you do ... today. When was the last time?"
2. "Go through that time with me, step by step."
3. "What was the most annoying part? What happened because of it?"
4. "What have you tried against it? What did that cost, in money or hours?"
5. "Why did you stop with it?", or "Why do you still use it?"
6. "If this stays as it is, what happens?"
7. "What did I not ask that I should have?"

Turn weak questions round:

| Weak | Better |
|---|---|
| Would you buy this? | What did you last buy against this problem? |
| Is that a problem for you? | When did it last happen? What did you do? |
| How much would you pay? | What does it cost you now? Then name a real price and wait |
| Do you like the design? | Please order something with it. I will say nothing |
| Would feature X help? | How do you manage without it? |

**When something can already be used,** watch instead of asking: give one task, keep quiet, write down where they stop, and do not help. The surprise is the result.

## 4. Practise, then talk

Offer one practice round: you play a customer who is friendly, busy and vague, he asks. Say clearly that you are playing. Nothing from it counts as proof. Afterwards two remarks: one question that led the witness, and one place where he should have waited.

For the real talk:

- He speaks less than a quarter of the time. After an answer, count to three before the next question.
- When praise comes: "Thank you. How do you do it now?"
- When a wish comes: "What would that let you do?"
- Recording only after a clear yes from the other person. Rules differ by country.
- Only at the end, and only when the problem is real, name the next step: a trial with a date, a price, a payment in advance, an introduction. A yes that costs nothing is not a yes.

Put agreed talks in the calendar with `create_event`; it asks him first.

## 5. One note per talk

Right after the talk, let him tell it and write it down with `save_note`, title "Customer talk: " with the date and initials, no full name:

- **Who:** kind of person, how he got to them.
- **What they did:** facts with time, cost, number.
- **Their words:** two or three sentences word for word.
- **What he thinks it means:** apart from the rest.
- **What they gave:** money, time, a name, a file, or only kind words.
- **Surprise:** or "none".

Ask for the exact words when he sums up. Never fill a gap with what they probably said.

## 6. Read them together

With `find_notes` or `read_file`. Count people, not mentions: three complaints by one person are one person. Table:

| Finding | People (of all) | Strongest words | Proof | Against it |
|---|---|---|---|---|

**Proof,** strongest first: paid; signed with a price; gave time or data for a trial; already pays for or built something against it; complained without being asked; said it is a good idea. The last one counts as nothing.

Then for each belief from step 1: **holds**, **does not hold**, or **not known yet**. With fewer than five talks everything is "not known yet", except a clear no. Look for what speaks against his idea and show it first. Do not give percent for such small numbers.

## 7. The result

Say in two sentences what changed. Then the table on a card with `show_card`, and one next step:

- no talks yet: five names and a day
- many talks, nobody uses anything: put the smallest usable thing into one person's hands
- used but not paid: a real price to the next three
- polite interest everywhere: the problem is too small. Say it, and load `idea-check` with `use_skill` if he wants to turn the idea

Offer a `remind`. Always say how many talks it rests on and which kind of person is missing. Names and notes of customers are private: never in search words, and not in a page or a pitch without that person's yes.
