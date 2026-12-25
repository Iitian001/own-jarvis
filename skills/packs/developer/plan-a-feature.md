---
name: plan-a-feature
title: Plan a feature
description: Turn a wish for a new feature or a bigger change into a plan that can be built. Settles scope, reads the existing code, draws the flow, chooses the structure and goes through edge cases, failures, tests and the way back.
gives: A one-page plan with what is in and out, the flow, the pieces with their files, a table of what can go wrong, the tests, and the order of work.
words: plan a feature, plan this feature, plan the feature, new feature for my, add a feature to my, technical plan, implementation plan, architecture for my, architecture of my, software architecture, review my technical plan, think of edge cases, feature plan karo, feature banana hai, app ka architecture, make a feature plan
example: Plan a feature for Documents/my-shop: customers can save a wish list
agents: change
tools: list_folder, find_files, read_file, look_at_project, web_search, read_page, show_card, save_note, ask_council, build_project, change_project, use_skill
source: gstack | plan-eng-review/SKILL.md, spec/SKILL.md, ship/sections/test-coverage.md
licence: MIT
changed: Rewritten as one short talk and one page instead of a review in many stages. Taken over are scope first, reading the code before asking, reuse before new code, the failure table and pass-or-fail criteria. The part about comparing designs that the source took from another author is left out, as are its logs, files and commands.
---

# Plan a feature

The aim: the owner gets everything the feature promises, with the fewest new parts, and no surprise at the end. Plan only. Nothing is built before he says yes.

## 1. What is wanted

Ask one question at a time, and only when the answer changes the plan. Usually these are enough:

- Who uses it, and what can they do afterwards that they cannot do now?
- What is the smallest version that already helps?
- What is explicitly **not** part of it? Settle this early.

Rules with "only" hide a second question. "Only members can see it": must every member see it, or is that open?

## 2. Read before you design

For a project that exists: `look_at_project` for the whole, then `read_file` for the places the feature touches and `find_files` for similar ones. Name files, not feelings: "sign-in is in src/auth.ts, there is already a table called orders".

Then look for what is already there, and stop at the first yes:

1. something in this project that does it or nearly does it
2. the language or framework itself
3. the browser, the operating system or the database
4. a package that is already installed
5. only now: new code, or a new package with a reason

For things that change quickly (a package, a service, a limit, a price) look it up with `web_search` or `read_page` and give the date.

## 3. Draw the flow

One line per path, from the click to the saved data and back:

```
press Save -> check input -> is he signed in? -> write to the table -> answer -> show it
```

Mark three kinds of places: where data comes from outside, where something is stored, and where another service is called. Those are the places that break.

Then settle the structure:

- Where is the one true copy of each piece of data? Everything else reads it from there.
- What is worked out from other data? Do not store it a second time, or say who keeps it right.
- Data that is searched, sorted or limited gets its own field. Data that is only read and written as a whole may be one block.
- When it touches tables or an interface for other programs, load `use_skill` with "data-and-api-design" for that part.

More than about eight files or two new services: stop and say so. Show the full plan and a smaller one that keeps the same promise, and what the smaller one costs.

## 4. Go through what can go wrong

Take every arrow of the flow and ask the questions that fit. Leave out the others.

| Place | Questions |
|---|---|
| Input | empty, too long, wrong kind, other languages, pasted twice |
| The person | presses twice, goes back, closes the page, has two tabs open, left it open for an hour |
| Rights | may this person see and change **this** entry, checked on the server? |
| Another service | slow, down, a strange answer, answers twice |
| Storing | half done, the same thing at the same time, the disk or limit is full |
| Amount | nothing yet, one, ten thousand |
| Old data | what happens to entries from before the feature? |

Fill in one line for each real case: **what fails · what the person sees · what the program does · which test shows it**. A case with no handling, no test and no message is a hole: close it in the plan, or put it in front of the owner.

When the right behaviour is his decision ("the payment fails after the mail went out"), ask him. Do not choose silently.

## 5. How we know it works

Three to seven sentences that are true or false. "An order older than 30 days answers with 410", not "works well". For each: a quick test, a test over several parts, or a look by hand. What must keep working from before gets a line too.

## 6. The way back

How is it switched off or undone? Is there a step that cannot be undone, such as deleting a column or sending mail to customers? That step comes last, alone, after a backup, and only with his yes.

## The page

Show it with `show_card`, in this order:

1. **Goal** in one sentence. **In** and **not in**.
2. **Flow**, as in step 3.
3. **Pieces:** file or part · new or changed · what it does · what it reuses.
4. **What can go wrong:** the lines from step 4.
5. **Done when:** the sentences from step 5.
6. **Order of work:** steps that each leave a working program, the risky one early.
7. **Open:** decisions he has to make, with your proposal. **Not checked:** what you assumed.

Spoken: the goal, the number of pieces, the biggest risk and the one decision you need. Offer to keep it with `save_note`.

Two ways that are truly close, and expensive to change later: offer `ask_council`. After his yes: `build_project` for something new, `change_project` for a folder that exists, one step of the plan at a time.
