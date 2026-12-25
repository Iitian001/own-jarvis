---
name: weekly-review
title: Weekly review
description: A 15-minute look at the week of a small company or project: the few numbers that matter, what was promised and what was done, cash, and at most three tasks for next week. Use at the end of a week or to set up such a habit.
gives: A dated note with the numbers against last week, promised against done, what was learned, how long the cash lasts, and one to three tasks for next week.
words: weekly review, review my week, my week in numbers, weekly numbers, weekly report for my company, look back at the week, look back at my week, numbers for my business, which numbers should I track, monthly review of my business, my runway, cash runway, how long does my money last, my burn rate, hafte ka hisaab, mera hafta kaisa, business week ka review, how was the week for my business, how was my week
example: Do the weekly review with me
tools: find_notes, save_note, read_file, calculate, show_card, remind, list_schedules, use_skill
source: gstack | retro/SKILL.md, retro/sections/report-format.md
source: own text
licence: MIT
changed: The source looks back on the code of a team. Kept: compare with the last time, check what was proposed then, praise and doubt only with an example, at most three things, nothing padded. The numbers of a company, the cash check, the questions and the note are own text.
---

# Weekly review

Fifteen minutes, the same form each week. The use comes from the row of weeks, not from one of them. Be friendly and exact; no applause and no blame.

## 1. The first time: choose the numbers

Ask what the company or project lives from, then settle:

- **One main number** that only rises when customers really get something.
- **Two to four helpers** that explain why it moved.
- **Cash** always, for a company.
- **A goal** for the main number with a day.

| Kind | Main number | Helpers |
|---|---|---|
| Shop | orders paid | visitors, share that buys, returns, left per order |
| Monthly service | money coming in each month | new, left, active this week |
| Service by the hour | hours paid | offers out, offers won, days until paid |
| App without income yet | people who came back this week | new, share that finishes the first task |
| Before the start | talks with real customers | trials agreed, paid in advance |

A number that he would not act on is left out. Followers, visits and downloads alone are such numbers. Write down exactly how each is counted and where it stands, so that it means the same next week.

## 2. Before you ask

`find_notes` with "Weekly review" gives the last notes. Read the newest two and the one from about four weeks ago: numbers, tasks, open points. If he keeps numbers in a file, `read_file`. Then ask only what is missing, all numbers in one question: "This week's orders, visitors, returns and the cash in the bank?"

No earlier note: say that this is week one, and compare nothing. A number he does not know is written as "not known". Never fill it in.

## 3. The talk

One at a time, short:

1. The numbers, if they are missing.
2. For each task of last week: **done, half, or not?** For "not": did something else matter more, was it too big, or did he avoid it?
3. "What surprised you this week?"
4. "What did a customer say or do?" If there was no customer in the week, that is a finding.
5. "What cost time and brought nothing?"

When he is short of time, only 1 and 2, then the note.

## 4. Look at it

Every sum with `calculate`.

| Number | This week | Last week | 4 weeks ago | Goal |
|---|---|---|---|---|

- **Small numbers:** from 4 to 6 is "two more", not "up 50%". Under about 30, give no percent.
- **One week is weather.** Speak of a direction only after three weeks the same way. A holiday or one big order explains a lot; say it.
- **Why** something moved is a guess until a helper number or a customer supports it. Call it a guess.
- **On the way?** What is missing to the goal / weeks left = needed per week. Compare with what he really makes.
- **Cash lasts:** cash / (money out - money in, per month, as the average of the last three months). When more comes in than goes out, write "earns its own way". Count only money that is there, not open invoices. **Less than six months: say it first, before everything else.** Six is a common rule of thumb, because finding money or cutting costs takes months.
- The same task moved for the third week: it gets smaller, goes to somebody else, or is dropped. Ask which.

## 5. Next week

At most three tasks, better one. Each is done or not done by the end of the week, has a day, and moves the main number or removes what blocks it. "Work on marketing" is none; "send the new price to five old customers by Wednesday" is one.

Then one thing he **stops** or leaves this week. If the three tasks together need more hours than he has, say so before he agrees.

## 6. The note

Say in two or three sentences: how the main number stands, the one thing to know, and the first task. Then `show_card` with the table, and `save_note` with a new note each week, titled "Weekly review" and the date as year-month-day. One note per week, because long notes are cut off when they are read later.

```
Numbers: name = value (counted how) ...
Cash: ..., lasts ... months, or "earns its own way"
Last tasks: done / half / not, with the reason
Good: at most 3, each with what proves it
Not good: at most 3, each with the likely cause (guess or known)
Learned from customers: ...
Next week: 1 to 3 tasks with a day
Stops: ...
Not known: ...
```

Leave out a line that has nothing to say.

## 7. Keep it going

The first time, offer a `remind` such as "every Friday at 16:00". Look with `list_schedules` first, so that there is only one. Every fourth review, ask: is the main number still the right one, and what would he drop from this list?

When a number points to a bigger job, name the guide and load it with `use_skill` if he wants: price or margin `pricing-check`, nobody buys `customer-talks`, too much work for one person `first-hires`, wrong direction `plan-review`.

This is a look at his own numbers, not bookkeeping. Tax, wages and yearly accounts belong to his accountant.
