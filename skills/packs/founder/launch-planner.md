---
name: launch-planner
title: Launch planner
description: Plans the start of a product, shop or service in small steps: first a few named people, then more, then everybody, with a number to reach before each step. Use when something is nearly ready or has waited too long to go out.
gives: A plan by days with who does what, a list of what must work before the first stranger comes, the sums from visitors to buyers, texts for the first posts, and a rule for when to stop.
words: launch plan, plan the launch, plan my launch, my product launch, launch my product, launch my startup, launch my shop, launch my service, launch checklist, go to market plan, go to market strategy, get my first users, get my first customers, first hundred customers, first 100 customers, first 100 users, when should I launch, ready to launch, launch kaise karu, product launch karna, pehle customers kaise, how do I launch my
example: Make a launch plan for my tiffin app
agents: missions
tools: calculate, web_search, read_page, build_project, create_event, remind, watch, save_note, show_card, mail_draft, use_skill
source: gstack | office-hours/sections/phase-2a-startup-diagnostic.md, plan-ceo-review/SKILL.md, plan-ceo-review/sections/review-sections.md
source: own text
licence: MIT
changed: From the source come "being ignored is a bigger risk than being copied", the smallest usable piece first, and that noticing trouble and a way back belong to a launch. The three rings, the sums, the day plan and the choice of channels are own text from general practice.
---

# Launch planner

A launch is not one big day. It is a few small ones, and each shows what to repair before the next. Mostly the danger is not that somebody copies it or sees a fault, but that nobody notices it.

## 1. What goes out

Settle four things, one question at a time, and only what is still open:

1. What can a stranger do on day one, from start to end? One thing.
2. Who is it for first? One kind of person, and where they already meet.
3. What counts as success, as a number with a day? Paid or used again, not visits or likes.
4. What still holds it back? For each point: does it break the one thing, or is it only not nice? Only the first kind delays the start.

If nobody has used it yet, do ring 1 this week, whatever is unfinished. If he cannot name five people for ring 1, that is the first problem; load `customer-talks` with `use_skill`.

## 2. Three rings

| Ring | Who | He goes on when |
|---|---|---|
| 1 By hand | 5 people he can name; he is there and watches | 3 of 5 finish alone, and 1 pays or comes back |
| 2 Small | about 25, invited one by one | the same fault has not come back, and he can answer everybody within a day |
| 3 Open | everybody in the chosen places | - |

The numbers are a start; fit them to his case and write them down **before** the ring begins. When a ring misses its number, repair and repeat it with new people. Going on anyway only shows the fault to more people.

## 3. What must work before the first stranger

He or somebody else really does each one. "Should work" is a no.

- The whole way from the first page to the result, on a phone, with a slow connection, by somebody who has never seen it.
- One real payment with real money, and the money back.
- The confirmation arrives, also not in the spam folder.
- One sentence at the top says what it is and for whom. A stranger can repeat it.
- Price, what is included, who is behind it, how to reach him.
- A way to notice trouble: who looks, where, how often. For a page of his own you can offer `watch` with a condition such as "not contains Order now", which tells him when that text is gone. It is no alarm: it looks only while the laptop is on, and a page that does not answer at all is not reported at once.
- A way back: how to take it offline or stop orders within ten minutes, and what the people who paid then hear.
- A copy of the data, and somebody has tried to bring it back.
- When it holds data of other people: the guide `insecure-defaults`, with `use_skill`, before ring 2.

## 4. The sums

Go backwards from the goal with `calculate`: goal of buyers / share that buys / share that starts = people who must see it.

Made-up example: 20 buyers, 1 in 10 who try it buys, 1 in 20 who see it tries it. That is 20 x 10 x 20 = 4,000 people. Now ask: where do 4,000 of these people come from in two weeks? When there is no answer, the goal or the way is wrong, and better now than on the day.

Every share is a guess until ring 2 has measured it. Do not present an average from the web as his number.

## 5. Two ways to people, not eight

| Way | Fits when | Costs |
|---|---|---|
| Writing to people one by one | the price is high or the group is small | hours |
| Groups and places where they already are | he is really part of them | trust, and time before |
| Partners who already have these customers | both gain something | patience, a share |
| A public post on the day (launch sites, social media) | it can be tried at once | one busy day |
| Search and useful pages | people look for the answer | months |
| Paid ads | what is left per customer is known and larger than the ad cost | money at once |

Choose one that works this week and one that grows. The rules of each group, site and app store change: read them with `read_page` on the day of planning and give the date. No bought reviews or votes, no made-up customers, no mass messages to people who did not ask for them.

## 6. The plan by days

Make the table with real dates and one name per line. Leave out what does not apply.

| Day | What |
|---|---|
| -14 | choose ring 1, write the sentence, start the list from step 3 |
| -10 | ring 1, watch, repair |
| -7 | ring 2, measure the shares, do the sums again |
| -3 | texts and pictures finished, somebody else reads them, last test of paying |
| -1 | change nothing but faults |
| 0 | out in the morning of the customers, on a day when he has time until the evening; answer everybody |
| +1 | sort: what broke, what did they misunderstand, what did they ask for |
| +2 to +7 | write personally to those who began and stopped: "What got in the way?" |
| +14 | compare with the number from step 1 and decide |

**Stop rule,** written before day 0: what makes him take it offline at once (wrong charges, data of others visible, orders he cannot fill), and which number after 14 days means "change it" and not "push harder".

## 7. The texts

One message, fitted to each place, never the same block everywhere: what it is, for whom, what is new for them, what it costs, one thing to do now. In the words customers used, not his own. Only true claims. Say openly that it is new and what does not work yet.

Write them ready to paste. He posts them himself. Mails to single people go to his drafts with `mail_draft`. A missing page: `build_project`.

## 8. The result

Say in two sentences the day it goes out and what holds it back now. Then on a card with `show_card`: rings with their numbers, day table, open points of step 3, the sums with their guesses, the stop rule. Keep it with `save_note`. Offer entries with `create_event` and a `remind` for the days 0, +1 and +14. When it is running, the guide `weekly-review` goes on.

**Ask an adviser about:** permits for his trade, imprint, terms and privacy text, consumer rights and returns, tax on the first sale, insurance, and the name (is it free to use?). Do not say a launch is legally in order.
