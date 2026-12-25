---
name: cloudflare-choice
title: Cloudflare choice
description: Decide whether and how to build something on Cloudflare. Picks the fitting parts (Workers, D1, KV, R2, Queues, Workflows, Durable Objects, Hyperdrive), warns of wrong uses, and checks limits and prices on the day.
gives: A small set of parts with one reason each, what was not chosen and why, limits and cost with date and address, and the first step.
words: build on cloudflare, use cloudflare for, host on cloudflare, cloudflare workers or, cloudflare worker, cloudflare pages, which cloudflare, cloudflare d1, cloudflare kv, cloudflare r2, cloudflare queues, cloudflare workflows, cloudflare or vercel, vercel or cloudflare, is cloudflare good for, cloudflare par banana, cloudflare use karu
example: Which Cloudflare parts do I need for an app where customers upload photos?
agents: council, missions
tools: read_page, web_search, list_folder, read_file, calculate, show_card, save_note, ask_council, use_skill
source: Cloudflare skills | skills/cloudflare/SKILL.md, skills/workers-best-practices/SKILL.md, skills/workers-best-practices/references/runtime-patterns.md, skills/workers-best-practices/references/configuration.md, skills/cloudflare/references/kv/patterns.md, skills/cloudflare/references/d1/README.md, skills/cloudflare/references/queues/patterns.md, skills/cloudflare/references/workflows/README.md, skills/cloudflare/references/r2/README.md, skills/cloudflare/references/hyperdrive/README.md
licence: Apache-2.0
changed: Cut from a list of about ninety products to the ones a small project needs, put into plain words, and turned round so that it also says when Cloudflare is the wrong choice. The step for limits and prices of the day and the form of the answer are new.
---

# Cloudflare choice

Cloudflare runs small programs close to the visitors, without a server to look after. Take few parts. Each one needs a reason in the owner's own words.

What you know may be old. **Limits, prices, names and what is only in a trial phase must be read today** from developers.cloudflare.com with `read_page`. Give the address and the date.

## 1. What is it?

Ask only what is missing, one at a time: who uses it, what is stored, does anything happen at the same moment for several people, does anything run for minutes, is there already code or a database? Read an existing project first (`list_folder`, `read_file`). Keep what works. "Move everything" is rarely the answer.

## 2. Pick by need

| He needs | Part | Not for |
|---|---|---|
| a website, an app or an interface | **Workers**, with the site's files as static assets. New projects start here; an older Pages project may stay as it is | long heavy computing, programs that need Linux |
| records with search and links | **D1** (a managed SQLite) | one giant database; everybody writing at once |
| his existing PostgreSQL or MySQL | **Hyperdrive** in front of it, database stays | replacing the database |
| settings and copies read very often | **KV** | counting, stock, sign-out at once: a change can be seen late, even by the one who made it |
| photos, files, backups | **R2**, with the facts about them in D1 | small records to search in |
| exactness between several people: chat room, booking, game, one counter | **Durable Objects**, one per room or thing | plain pages; one object for everybody |
| do it later, or soften a rush | **Queues** | a chain of steps that wait for each other |
| several steps that retry, wait for hours and go on after a break | **Workflows** | one quick job |
| something every night | **Cron Triggers**, which start one of the two above for longer work | |
| a model that sees, writes or searches his texts | **Workers AI**, **AI Search** | when he already pays another provider that is good enough |
| a helper with memory, chat and a timetable | **Agents** (built on Durable Objects) | a simple form |
| a program in a container, or running code nobody trusts | **Containers**, **Sandbox** | ordinary requests |
| forms without robots | **Turnstile**, checked on the server too | the only protection |

Durable Objects or agents: load `use_skill` with "cloudflare-state".

Common small sets:

- A shop window or company site: Workers with static assets. Nothing else.
- An app with accounts: Workers and D1.
- Uploads: Workers, R2 for the files, D1 for the facts, Queues when something is worked on afterwards.
- A live room: Workers and one Durable Object per room.

## 3. When it does not fit

Say it openly when one of these is true:

- It must run on his own computer or in his own network only.
- It needs programs, drivers or lots of memory that a Worker does not have. A Worker has a small memory (128 MB in the source, look it up) and a limit on computing time.
- It lives from one big existing database far away: then nearness to the visitor helps little. The Worker should be placed near the database.
- A law or contract fixes where data may be: read the current page on data location first.
- He already has a host that works, and no pain. Then stay.

Being tied down is real: Workers with standard code move easily, Durable Objects and Workflows do not. Name it.

## 4. Check the numbers of the day

For each chosen part read its page for limits and for price, for example:

```
https://developers.cloudflare.com/workers/platform/limits/index.md
https://developers.cloudflare.com/workers/platform/pricing/index.md
https://developers.cloudflare.com/d1/platform/limits/index.md
https://developers.cloudflare.com/kv/platform/limits/index.md
https://developers.cloudflare.com/r2/pricing/index.md
https://developers.cloudflare.com/workers/platform/storage-options/index.md
```

A page moved: find it with `web_search`. Then a small sum with `calculate` from **his** amounts: visits, stored data, writes. Write the assumptions next to it. What happens when the free amount is used up: does it stop, or does it cost? Could not read a page: say "not checked" and give no number from memory.

## 5. Rules that belong into the plan from the start

- Keys and passwords only as secrets, never in the code or the settings file.
- Parts are reached through their binding, not over the public interface with a key.
- Anything from Queues can arrive twice. Doing it twice must do no harm.
- No data of a visitor in variables outside the request: the next visitor could see it.
- Logs and traces on before the first real visitor.
- A test place and a real one, each with its own data.

## Tell the owner

Spoken: "Two parts are enough: ... because ...". On a card (`show_card`):

- part · what it does for him · why this one
- **left out** and why, in a line each
- limits and cost with date and address, and what they assume
- what ties him down, and the biggest risk
- the first step this week

A close call that is expensive to change later: offer `ask_council`. Going online is the skill "cloudflare-deploy". `save_note` keeps the choice.
