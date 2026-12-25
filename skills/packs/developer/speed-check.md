---
name: speed-check
title: Speed check
description: Find out why a website, a program or a database query is slow, and make it faster with proof. Measures first, names the one part that costs the time, changes one thing and measures again. Not for a slow laptop.
gives: Numbers from before and after with the spread, the one part that cost the time, and the few changes that are worth it, biggest first.
words: website is slow, my website slow, my site slow, page is slow, page loads slowly, app is slow, my app slow, api is slow, query is slow, slow query, slow code, speed up my website, speed up my site, speed up my app, speed up my code, make my website faster, make my code faster, page speed, core web vitals, lighthouse, website slow hai, website fast karo, code fast karo, website takes ages, site takes ages, page takes ages, website takes forever, website takes too long, page so slow, site so slow, website so slow, app so slow, api takes, app takes too long, app takes ages
example: My website is slow, find out why: https://my-shop.example
agents: change
tools: run_command, read_page, web_search, screen_look, screen_do, list_folder, find_files, read_file, look_at_project, change_project, calculate, show_card, save_note, use_skill
source: Cloudflare skills | skills/web-perf/SKILL.md, skills/workers-best-practices/references/configuration.md
source: gstack | benchmark/SKILL.md, plan-eng-review/SKILL.md
source: Vercel agent skills | skills/react-best-practices/SKILL.md, skills/react-best-practices/rules/async-parallel.md, skills/react-best-practices/rules/bundle-barrel-imports.md
licence: Apache-2.0, MIT
changed: Rewritten for what Jarvis can measure on a Windows laptop. The limits for page speed and "check before you advise" come from Cloudflare, five runs with middle value and spread from gstack, the order for React and Next.js from Vercel. The questionnaire that gstack took from another author, browser recordings and stored baselines are left out.
---

# Speed check

No advice without a number. Most of the time goes into one place, and it is often not the one people suspect.

## 1. What is slow, for whom?

One question if it is not clear: what does he do, and how long does it take? Slow for him alone, or for everybody? Always, or only the first time? Set the goal now, for example "the first page under two seconds". Without a goal nobody knows when to stop.

If the whole laptop is slow, this is the wrong guide.

## 2. Measure

Always the way real people have it: the finished build and not the developer's version, real amounts of data. **Five runs**, take the middle one and note the lowest and highest. One run is only a rough look: call it that.

**A page or an interface, first answer of the server.** `run_command`, allowed by the owner. In Windows it must be `curl.exe`:

```
1..5 | ForEach-Object { curl.exe -s -o NUL -w "%{http_code} first %{time_starttransfer} all %{time_total} bytes %{size_download}\n" https://my-shop.example/ }
```

Every answer must be 200. Any other answer is a failure, not a time: find out why first.

**What a visitor feels, for a public address.** Tell him first that this gives Google the address, and leave it out for a page nobody should know yet. Open `https://pagespeed.web.dev/` with his address in Jarvis's browser (`screen_do`, then `screen_look`). Read both blocks: real visitors, if there are enough, and the test run. Usual limits, look them up at web.dev/articles/vitals because they can change:

| Number | What it is | Good | Poor |
|---|---|---|---|
| LCP | the biggest thing is visible | under 2.5 s | over 4 s |
| INP | answer to a press | under 0.2 s | over 0.5 s |
| CLS | the page jumps | under 0.1 | over 0.25 |
| TTFB | first answer of the server | under 0.8 s | over 1.8 s |

All good: say so and stop. Nobody needs to repair a fast page.

**A program or script:** `Measure-Command { ... }` around the project's own command, five times. **A database query:** ask the database for its plan (`EXPLAIN`; with SQLite `EXPLAIN QUERY PLAN`). `EXPLAIN ANALYZE` really runs the query: only for reading ones.

## 3. Find the one place

Split the time until one piece holds most of it: network, server, database, download, drawing, script. Then read the code of that piece. Typical finds, most frequent first:

| Where | What to look for |
|---|---|
| Server | a query inside a loop; calls one after the other that do not need each other; a call to a service on every request; no time limit |
| Database | a search or sort without an index; everything loaded, ten shown; `SELECT *` with large fields; a lock |
| Distance | the program runs far from its database and asks it several times |
| Download | pictures larger than shown; a whole library for one function; the same files loaded anew each time |
| Drawing | scripts and fonts that block the first picture; pictures without width and height, so the page jumps |
| Press | long work in one go after a press; a big list drawn completely |
| Program | the same thing worked out again and again; a list searched inside a loop; a file read whole |

React or Next.js, in this order: calls that wait for each other; too much script in the first load; the server sends more than the page needs; only then needless drawing. "useMemo everywhere" is almost never the answer.

Check before you advise: is it really unused, really large, really on this path? How much can it save at most? A piece that takes 0.2 of 3 seconds can save 0.2 seconds, no more. `calculate` helps.

## 4. Change one thing

The biggest first. Prefer to do less over doing it more cleverly: remove, load later, load side by side, fetch less, add an index. Storing results (a cache) comes last. Before one, answer: how old may the data be, who empties it, and can one visitor ever see the data of another?

`change_project` with the place, the one change and "nothing else". He sees every line. An index or a change to a real database: load `use_skill` with "data-and-api-design" first.

## 5. Measure again, the same way

Same command, same place, five runs. If the new middle lies inside the old spread, it is **no** proven difference. Say that, and offer to take the change back. Check too that the result is still right: tests, and one look at the page.

Goal reached: stop.

## Tell the owner

Spoken: "From 3.1 to 1.4 seconds. It was the pictures." Written, with `show_card`:

- goal · before · after, each with the middle value, spread and number of runs
- the one place, and how you know
- what else is worth it, with the most it can save; and what is **not** worth it
- measured from where, and not measured: phones, other countries, many people at once

A number from his laptop is not the number of his visitors. Say which one it is. `save_note` keeps it for the next comparison.
