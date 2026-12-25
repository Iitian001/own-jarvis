---
name: cloudflare-state
title: Cloudflare state
description: Build or review things on Cloudflare that remember and coordinate, with Durable Objects or the Agents SDK. For chat rooms, bookings, games, counters, live updates, timers and AI agents that keep their state.
gives: A design with one object per thing, code patterns that keep data safe, a list of found mistakes with file and line, and tests for restart, double calls and timers.
words: durable object, durable objects, cloudflare agent, cloudflare agents, agents sdk, chat room on cloudflare, websocket on cloudflare, live updates on cloudflare, stateful worker, cloudflare counter, cloudflare booking, cloudflare par agent, cloudflare chat app
example: Review the durable objects in Documents/my-chat
agents: change
tools: list_folder, find_files, read_file, read_page, look_at_project, change_project, run_command, show_card, use_skill
source: Cloudflare skills | skills/durable-objects/SKILL.md, skills/durable-objects/references/rules.md, skills/durable-objects/references/testing.md, skills/agents-sdk/SKILL.md, skills/agents-sdk/references/state-scheduling.md, skills/agents-sdk/references/routing.md, skills/agents-sdk/references/durable-execution.md, skills/agents-sdk/references/queue-retries.md, skills/agents-sdk/references/workflows.md, skills/agents-sdk/references/human-in-the-loop.md, skills/agents-sdk/references/mcp.md, skills/workers-best-practices/references/platform-apis.md
licence: Apache-2.0
changed: Two skills joined into one and cut to the decisions and the mistakes that lose data. The examples are shortened, the sections about sign-in to agents and about reviewing are put together new, and the pages to read are named only once.
---

# Cloudflare state

A Durable Object is one small program with its own storage that exists once in the world for a given name. Everything about one chat room goes through one object, so there is never a quarrel about who was first. An agent of the Agents SDK is such an object with chat, timetable and helpers on top.

The names of functions change. **The versions installed in the project win over this text**: read `package.json`, the generated types and the current page with `read_page` before you write code.

```
https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/index.md
https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/index.md
https://developers.cloudflare.com/durable-objects/best-practices/websockets/index.md
https://developers.cloudflare.com/agents/agent-class/index.md
https://developers.cloudflare.com/agents/agent-class/schedule-tasks/index.md
```

## 1. Is it the right tool?

Yes: several people or requests must agree on one thing (room, document, seat, game, account), or something needs a timer or an open line of its own. No: plain pages, records you search across all customers (that is D1), files. Not sure: load `use_skill` with "cloudflare-choice".

Object or agent? A plain object for a counter, a booking or a room. An agent when a model talks, uses tools, keeps a conversation or works on a timetable.

## 2. Cut it right

- **One object per thing that must agree:** per room, per event, per user. Never one for the whole app: everything would wait in one line.
- The name comes from the thing, so the same name always finds the same object: `getByName("room-123")`.
- A question over **all** rooms does not fit. Keep a short list in D1 as well, and say who writes it.
- Whoever knows a name can ask for the object. So the Worker checks sign-in and rights **before** it passes a request on. A name is not a password.

## 3. Pattern

```
// settings file
"durable_objects": { "bindings": [{ "name": "ROOM", "class_name": "Room" }] },
"migrations": [{ "tag": "v1", "new_sqlite_classes": ["Room"] }]

// code
import { DurableObject } from "cloudflare:workers";
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, text TEXT NOT NULL, at INTEGER NOT NULL)");
    });
  }
  add(id: string, text: string) {
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO messages VALUES (?, ?, ?)", id, text, Date.now());
  }
}
// in the Worker, after checking the rights
await env.ROOM.getByName(roomId).add(messageId, text);
```

The project may use the newer `cloudflare.config.ts` instead of a wrangler file. Then keep to its form and read the page on class changes.

## 4. Mistakes that lose data or stop the app

Use this as the list for a review. For each hit: file, line, what triggers it, what is lost.

| Look for | Why it is bad | Better |
|---|---|---|
| state only in `this.x` | the object is put to sleep or restarted at any time, and it is gone | write first, then remember; load again after waking |
| `await` for something outside between reading and writing | another request can slip in between | do both without a wait, or check again afterwards |
| an outside call inside `blockConcurrencyWhile`, or that call in every request | everybody waits | only for setting up tables in the constructor |
| two `setAlarm` for two jobs | there is one alarm per object, the second replaces the first | a table of jobs, the alarm for the earliest |
| an alarm or a call that does harm the second time | both can run again | a key for each job, stored as unique |
| an open line kept in memory only | the object cannot sleep, and forgets who is who | the hibernation form of WebSockets, with the facts stored at the connection |
| a changed old entry under "migrations" | the class or its data can be lost | always a new tag; deleting a class deletes its data |
| `env.X` inside such a class | it is `this.env.X` there | |
| class name, export and binding differ | "not found" at the start | the same spelling in all three |
| text of a user put into SQL | break-in | `?` and values |

## 5. Agents SDK, in addition

- State the page needs at once goes through `setState`; long lists and history go into its SQL.
- `setState` from the page can be refused in `validateStateChange`. Without it a visitor can write into the state.
- Every method marked `@callable()` can be called by whoever is connected. Check rights inside, and in `onBeforeConnect` and `onBeforeRequest`.
- Address: the class `ChatRoom` becomes `/agents/chat-room/<name>`.
- `experimentalDecorators` in the TypeScript settings must stay off, and the Node compatibility flag on.
- Its queue works one after the other. A job that keeps failing blocks the rest and is thrown away in the end: record failures yourself.
- Work that takes long or must survive a restart: a Workflow for many steps with repeats; `runFiber` with saved in-between states for one. After a restart only the saved state is there.
- Before an agent sends, pays or deletes, a person must say yes, and no answer in time means no.
- A server that offers tools to other AI programs (MCP): `createMcpHandler`, not the older `McpAgent`. With sign-in from the first day.

## 6. Test

In the Workers runtime with Cloudflare's Vitest integration, as the project already does it. At least:

- two names do not see each other's data
- the same call twice changes things once
- after a restart the data is there. Two calls in a row do **not** prove that: look into the storage
- the timer runs, does its work, and sets itself again
- somebody without rights is refused

Commands go through `run_command`, one at a time; the owner sees and allows each.

## Tell the owner

Spoken: is it sound, and the one thing that could lose data. On a card (`show_card`): what is one object, what is stored, the found mistakes with file and line, tests that ran and that did not. Repairs after his yes with `change_project` (if it does not know the folder yet, `look_at_project` first). Going online: the skill "cloudflare-deploy". Moving stored data between classes can fail for good: a plan and a copy first.
