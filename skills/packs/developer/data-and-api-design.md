---
name: data-and-api-design
title: Data and API design
description: Design tables, fields and indexes, or an interface (API) other programs use, so that wrong data cannot get in and later changes stay possible. Also for changing a live database without losing data, and for reviewing a design.
gives: The tables or addresses with their rules, the reason for each decision that is hard to change later, and a safe step-by-step change plan with the way back.
words: database design, design a database, design the database, database schema, design my tables, table design, data model, which database, api design, design an api, design the api, rest api, api endpoints, database migration, migrate my database, change the database, add a column, add an index, database banana hai, database kaise banau, api banana hai
example: Design the database for a small booking app with rooms and guests
agents: change, council
tools: list_folder, find_files, read_file, look_at_project, web_search, read_page, run_command, change_project, show_card, save_note, use_skill
source: gstack | plan-eng-review/SKILL.md, spec/SKILL.md, review/specialists/cross-cutting.md
source: Cloudflare skills | skills/cloudflare/references/d1/patterns.md, skills/cloudflare/references/d1/configuration.md, skills/cloudflare/references/kv/gotchas.md, skills/cloudflare/references/queues/patterns.md, skills/cloudflare/references/queues/gotchas.md
licence: Apache-2.0, MIT
changed: Put together new from several texts and written for any database, not only Cloudflare's. From gstack come storage that follows the questions, one true copy of each piece of data and harm that cannot be undone; from Cloudflare the rules on indexes, pages of results, double delivery and old copies. The step-by-step change of a live table and the interface part are new.
---

# Data and API design

Code is easy to change. Stored data and a promise to other programs are not. So spend the time here on what will be hard to take back.

## 1. The questions first

Before any table, write down with the owner:

- the things (guest, room, booking) and how many: one guest has many bookings
- the five questions the program asks most: "which rooms are free on Friday?"
- the rules that must **never** be broken: "a room is never booked twice"
- rough amounts: ten, ten thousand or ten million, and what grows
- what is private, and how long it may be kept

An existing project: read its tables, models and migration files first (`look_at_project`, `find_files`, `read_file`). Follow its names and habits.

## 2. Tables

- One table for one kind of thing. One fact in one place. What can be worked out (a sum, an age) is not stored, or it is said who keeps it right.
- A field you search, sort, limit or change alone gets its own column. A block of JSON only for what is always read and written whole.
- **Let the database guard the rules:** not empty, unique, belongs to an existing entry, allowed range. A check in the program alone fails when two people press at once. "Look whether it is free, then book" needs a unique rule or one transaction.
- Money as whole numbers in the smallest unit, with the currency. Time in UTC, plus the time zone when a local time matters. Yes/no pairs that can contradict each other become one state field.
- Every table: a key that never changes and says nothing private, and the time it was made. Deleting: decide for each link whether the children go too, block it or stay.
- Several customers in one system: every private row says whose it is, and every question asks for it.

**Indexes** follow the five questions: the columns in the search first, then the one it is sorted by. The unique rules already are indexes. Each further one makes writing slower, so none "just in case". Prove it with the plan of the query, not by feeling.

**Which database?** When nothing speaks against it: SQLite for one computer or a small app, PostgreSQL when several servers write or it will grow. A store of keys and values is for settings and copies that may be a little old, never for counting, stock or money. For a choice inside Cloudflare load `use_skill` with "cloudflare-choice".

## 3. An interface (API)

For each address: what it does · who may · what goes in · what comes out · what can go wrong.

- Names are things in the plural, the method is the action: `GET /bookings`, `POST /bookings`, `DELETE /bookings/{id}`.
- **Rights on the server, for this entry.** That somebody is signed in does not mean booking 17 is his. Never trust a user number sent along by the page.
- Check everything that comes in: kind, length, range, unknown fields. Values go into SQL only as parameters. Names of columns to sort by only from a fixed list.
- Lists always come in pages, with a highest size and a fixed order, best "after this entry" and not "page 900".
- One shape for errors: a short code for the program, a sentence for the person, the field. 400 wrong input, 401 not signed in, 403 or 404 not yours, 409 conflict, 429 too often. No inside details.
- **Twice is normal.** Networks repeat and people press again. Anything that pays, books or sends takes a key from the caller, and the same key gives the same result. The database holds that key as unique: "look, then write" is not enough.
- Work over a few seconds: accept it, give a number back, let them ask for the state.
- Later changes: adding a field is safe. Renaming, removing or a new meaning breaks others. Then old and new side by side, with a date for the end.
- Send only the fields that are needed. Never the whole row.

## 4. Changing a live database

Never one big step. Each step works with the old **and** the new program:

1. Add the new column or table, empty allowed. Nothing uses it yet.
2. The program writes both, reads the old one.
3. Fill in the old rows in small portions that can be started again. Count: do the numbers match?
4. The program reads the new one. Wait some days.
5. Stop writing the old one. Remove it last, alone, after a backup that was **tried out**.

Before step 1 run it on a copy. Ask: how long is the table locked, and what if it stops in the middle? Use the project's own migration tool and never change a migration that already ran. Commands go through `run_command`; the owner sees and allows each. Name the database in the sentence before it: the test one or the real one. Removing, renaming and rewriting rows need their own clear yes.

## 5. Test the design

Go once through the five questions and the unbreakable rules: which table and index answers it, what stops the breach? Then: two at the same moment, the same request twice, no entries, a million entries, a customer who wants to be deleted. A question without an answer means the design is not finished.

## Tell the owner

Spoken: the shape in two sentences, the decision that is hardest to change, and the question he must settle. On a card (`show_card`): tables or addresses with their rules, a line of reasons for each hard decision, the change plan with the way back, what is assumed and not checked. Limits and prices of services change: look them up with `web_search` or `read_page` and give the date. Building it comes after his yes, with `change_project`; `save_note` keeps the design.
