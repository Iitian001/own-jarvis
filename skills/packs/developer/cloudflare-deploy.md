---
name: cloudflare-deploy
title: Cloudflare deploy
description: Set up, check and put a Cloudflare Workers project online, with the right tool (cf or Wrangler), the right account and secrets kept safe. Also for errors at deploying, logs, D1 changes and going back to an older version.
gives: A checked project online at a named address, with what was deployed where, what the live check showed, the way back and what stays open.
words: deploy to cloudflare, deploy on cloudflare, deploy my worker, deploy the worker, deploy my cloudflare, wrangler, wrangler deploy, wrangler error, cloudflare deploy, cloudflare error, cloudflare logs, cloudflare secret, publish on cloudflare, cloudflare par deploy, cloudflare par daalo, worker deploy karo
example: Deploy my worker in Documents/my-api to Cloudflare
tools: list_folder, find_files, read_file, read_page, web_search, run_command, change_project, edit_file, screen_look, screen_do, show_card, save_note, use_skill
source: Cloudflare skills | skills/cf-cli/SKILL.md, skills/wrangler/SKILL.md, skills/workers-development/SKILL.md, skills/cloudflare-app-bootstrap/SKILL.md, skills/workers-best-practices/SKILL.md, skills/workers-best-practices/references/configuration.md, skills/workers-best-practices/references/runtime-patterns.md, skills/cloudflare/references/d1/configuration.md
licence: Apache-2.0
changed: Several skills joined into one order of work for a Windows laptop, where every command is shown to the owner and cannot ask him anything back. Installing, updating or changing the tool happens only when the owner wants it. The list of faults in the code is shortened, and the table of errors is new.
---

# Cloudflare deploy

Order: look, check here, dry run, the owner's yes, out, look at the live address. The general questions before a release and the watching afterwards are in "ship-and-watch"; this guide has what is special about Cloudflare.

Commands and settings change often. Before one you are not sure of, look at its own help (`--help`) or read the current page with `read_page`, for example:

```
https://developers.cloudflare.com/cf/wrangler/reference/index.md
https://developers.cloudflare.com/workers/wrangler/commands/index.md
https://developers.cloudflare.com/workers/configuration/secrets/index.md
https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/index.md
```

## Commands on this laptop

`run_command` runs one PowerShell 5.1 command in the project's folder. The owner sees and allows each.

- One command per call. `&&` does not work there.
- It cannot answer questions and ends after at most 10 minutes. So sign-in, typing a secret and a server that stays open (`dev`, live logs) are done by the owner in his own terminal: give him the exact line. When nobody can answer, a tool may take its own default answer or stop. Read the output for that.
- Use the project's own version: its scripts, or `npx --no-install wrangler ...`. "Not found" means it is not installed. Installing needs his yes.

## 1. Which tool?

| In the folder | Tool |
|---|---|
| `cloudflare.config.ts` | `cf` |
| `wrangler.jsonc`, `wrangler.json` or `wrangler.toml` | the project's Wrangler. `cf migrate` is possible, but only as a job of its own when he wants it |
| neither, new project | `cf`, which Cloudflare names as the standard for new projects. Check that on the day |

One tool per project. Do not add the settings file of the other.

## 2. Read the project

Settings file, `package.json`, the main file. Check:

- **Date and flags:** a compatibility date is set. Code with Node parts needs the Node compatibility flag. Tests can be green without it, because the test tool switches it on by itself.
- **Bindings:** every `env.NAME` in the code stands in the settings with the same spelling. An entry without its id can make the tool create a **new, empty** store at deploying.
- **Places:** a test environment does not take over every setting from the top level. Look at its own bindings and values.
- **Secrets:** no key in the code or in the plain values of the settings. Local files with secrets are in `.gitignore`. They stay closed to you: ask whether a name is set, never for the value.
- **Logs and traces:** both on. In a wrangler file:

```
"observability": { "enabled": true, "logs": { "enabled": true }, "traces": { "enabled": true, "head_sampling_rate": 0.01 } }
```

And in the code, the faults that show only online:

| Look for | Harm |
|---|---|
| a variable outside the function that keeps data of a request | the next visitor sees it |
| a call without `await` and not in `ctx.waitUntil(...)` | silently not done |
| the whole of a large body read with `.text()` or `.arrayBuffer()` | memory runs out; pass the stream on |
| `Math.random()` for a key or token | can be guessed; `crypto.randomUUID()` |
| `const { waitUntil } = ctx` | breaks when running |
| `passThroughOnException()` | hides faults |

Repairs with `change_project`, or one line with `edit_file`. He sees them.

## 3. Check here

The project's own type check, tests and build. After a change of bindings let the tool write the types again (`wrangler types` or `cf workers types`), never by hand. Then the dry run: `wrangler deploy --dry-run` or `cf deploy --dry-run`. It shows size and bindings. It does **not** prove that the stores exist or that the program works.

If he runs the local server: one real request that reads and writes. A binding marked "remote" touches the **real** store even then.

## 4. Who and where

`wrangler whoami` or `cf auth whoami`. Right account? Say it before you go on: worker, account, place (test or real), address. Not signed in: he runs `wrangler login` or `cf auth login` himself. A token never goes into the chat or into a command.

**Secrets:** he types `wrangler secret put NAME` in his own terminal. Know that this puts a new version online at once. In a `cf` project look up the matching command.

**Changes to a D1 database** come before the program and must fit the old version too. First with `--local`, then the list of what is waiting, a backup, and only with a separate yes with `--remote`. Always write one of the two. See `use_skill` "data-and-api-design".

**Values changed in the dashboard** can be overwritten by the settings file. Ask whether he changed something there.

## 5. Out

Card with `show_card`: worker, account, place, what is new, what was checked, how to go back. Then his yes and one command: the project's deploy script, `wrangler deploy` (with `--env <name>` for a place) or `cf deploy`. Read all of the output: address, version number, new stores, warnings.

## 6. Look at the live one

Open the address with `screen_do` and `screen_look`: the first page and one path that reads from the store. Errors: he opens the live logs (`wrangler tail`) in his terminal, or the logs in the dashboard, and you read them with him.

| Message | Look first at |
|---|---|
| 1101, "threw exception" | the logs; often a missing binding or secret at this place |
| 1102, limits exceeded | computing time or memory; a loop or a large body |
| 52x | Cloudflare cannot reach **his** server behind it; not the Worker |
| binding undefined | spelling, or missing for this environment |
| "Could not resolve node:..." | the Node flag, the compatibility date |
| old page | cache; the wrong place deployed |
| "Authentication error", code 10000 | the wrong account, or rights of the token |

Numbers not in the table: search the exact text with `web_search`, prefer developers.cloudflare.com.

**Back:** `wrangler rollback`, or in a `cf` project the command from its help. It brings back the program, not the data in D1, KV or R2, and not the stores. It needs his yes. Then look again.

## Tell the owner

Spoken: "It is online and I saw it work at ...", or what stopped it. Written: address, version, account, place, secrets that are still missing by name, what was not tested, the line for going back. `save_note` keeps the steps for next time.
