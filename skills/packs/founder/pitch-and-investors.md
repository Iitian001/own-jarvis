---
name: pitch-and-investors
title: Pitch and investors
description: Makes a pitch deck, a short pitch and mails to investors in which every claim has a proof, and practises the hard questions. Checks first whether outside money is needed at all. Use before raising money or presenting a company.
gives: A two-sentence pitch, a deck slide by slide with the proof behind each number, a short investor mail for each person, and the ten hardest questions with honest answers.
words: pitch deck, investor deck, investor mail, investor email, write to investors, mail to investors, find investors, talk to investors, raise money for my, raise funding, fundraising for my, funding for my startup, my seed round, my elevator pitch, elevator pitch for my, pitch my startup, pitch my company, demo day pitch, funding chahiye, investor ko mail, investor ko kya bolu, pitch banao
example: Help me with a pitch deck for my startup
tools: calculate, web_search, read_page, find_notes, read_file, build_project, save_note, write_file, mail_search, mail_draft, mail_send, remind, use_skill
source: gstack | office-hours/sections/phase-2a-startup-diagnostic.md
source: own text
licence: MIT
changed: From the source come the order of proof, the test in two sentences that a stranger must be able to repeat, and the doubt whether money is the next step at all. Deck, mail, list of investors and practice are own text from general practice.
---

# Pitch and investors

An investor remembers one sentence and one number. The work is to find those two and to make sure that they are true.

## 1. Is money the next step?

Ask: **"What would the money do in the first six months that cannot happen without it?"**

- No clear answer, or nobody uses or pays yet: say plainly that a first real customer will bring more than a deck, and offer `idea-check` with `use_skill`. If he still wants the deck, make it.
- Then the other ways: customers who pay in advance, a grant, a loan, a smaller plan. Outside money costs a share of the company, control, and months of his time.
- The sum: monthly need x months until the next proof + a reserve. Use `calculate`. "We raise ... to reach ... by ..." with three real things in it, or there is no sum yet.

## 2. The list of facts comes before the slides

Collect from him, his files and his notes. One line for each claim:

| Claim | Number | From when | Proof | Sure? |
|---|---|---|---|---|

- No number in the deck that is not in this list. A missing one is left out or called an estimate, with how it was reached.
- Say exactly what is counted. Signed up is not active, promised is not paid, sales is not profit. An investor checks this, and one wrong number costs all the others.
- Names and logos of customers only with their yes.
- Market size from below: buyers he can reach x price per year. A big figure from a report alone says nothing. Look up what he needs with `web_search` and `read_page`, with source and date.

## 3. Two sentences

First what it does, for whom, so that one can picture it. Then the strongest proof. No "platform", "smart" or "revolution".

"We collect the daily orders of small bakeries by voice message and turn them into one shopping list. 14 bakeries pay for it, and none has left since May." (Made up, only the form counts.)

Test: he says it once to somebody new, and that person repeats it. What they get wrong gets rewritten. You cannot be that test, because you know the whole story.

## 4. The deck

Ten slides or fewer, one message each, and the title **is** the message ("Bakeries lose two hours a day on orders", not "Problem"). The strongest slide comes second, whatever it is.

| Slide | Must show |
|---|---|
| 1 Name | the first of the two sentences |
| 2 Problem | one real person, what it costs them today |
| 3 Answer | what changes for them, one picture of the real thing |
| 4 Proof | who pays or uses it, over time, with dates |
| 5 How it earns | price, what is left per customer |
| 6 Market | the sum from below |
| 7 Others | what people use today, and why they change. "We have no rivals" is always wrong |
| 8 Team | why these people, one line each |
| 9 Next | what the last months showed, what comes next |
| 10 The ask | how much, for what, what is proven afterwards |

Leave out what has no content yet. For slide 5 load `pricing-check`, for slide 7 `competitor-research`, with `use_skill`.

Write for each slide: title, at most three short lines, the picture or chart it needs, and what he says to it (20 to 40 seconds). Two versions differ: the one he talks to has few words, the one he sends must explain itself.

**What you can make:** the full text with `write_file`, or a web page with one screen per slide with `build_project`; he can print that to PDF from the browser. You cannot make a PowerPoint file. Say so before he expects one.

## 5. Whom to write to

With `web_search` and `read_page`, for each investor: puts in money at this stage, in this field, in this country; an investment of the last two years as proof, with address and date; does not already own a direct rival. Ten that fit beat a hundred. Order them: people he knows, people who know them (look with `mail_search` if he agrees), strangers last.

Take an address only from a public page. Never guess one. Beware of "investors" who want a fee first.

## 6. The mail

At most 120 words, a new one for each person:

1. Subject: what it is and the best number.
2. Why this person: one true sentence with an exact reason.
3. The two sentences.
4. One more proof.
5. What is raised, and one easy question: "Do you have 20 minutes next week?"

No attachment with secrets, no "quick question", no false hurry, no "others are in already" unless it is signed. Ask for an introduction with a short text that can be passed on as it is.

Show him each mail. Then `mail_draft`, so that he can still change it. Send with `mail_send` only when he says so; each mail asks him by itself. One reminder after about a week, one more at most: offer a `remind`.

## 7. Practise

You play a fair but doubtful investor, one question at a time. Say that it is practice. Always ask:

why now / why you / what if a big company copies it / how do you find the next hundred customers / what does winning one cost / why did customers leave / what is the weakest point / what if you get half the money / what would make you stop / who owns the code, the name and the contracts?

After each answer: one remark, and a shorter version. "I don't know yet, I will send it by Friday" is a good answer. A made-up number is the worst one.

## 8. The result

Say what is strongest and what is still missing. Hand over the list of facts, the deck text, the mails, and the questions he had no good answer to. Keep them with `save_note` if he likes.

**Ask an adviser about,** before he signs or promises anything: the form of the investment, the value and how the shares are spread, rights of the investor, agreement between founders, who may legally be offered shares, money from abroad (in India this has rules of its own), and tax. This page is no legal or investment advice, and nobody can promise that money comes.
