---
name: insecure-defaults
title: Insecure defaults
description: Check the owner's own project for settings that are unsafe when nobody sets them, such as built-in passwords and keys, sign-in that is off by default, debug pages, open access and weak encryption. Each finding is traced to real harm.
gives: A list of unsafe defaults that really run, each with file, line, what somebody could do with it and the safe version, and what was ruled out.
words: insecure default, unsafe default, unsafe settings, is my app safe, is my project safe, hardcoded password, password in code, default password, debug mode on, before I go live, safe to put online, before I put it online, app secure hai kya, app safe hai kya
example: Check Documents/my-shop for insecure defaults before I put it online
agents: change
tools: list_folder, find_files, read_file, look_at_project, change_project, show_card, save_note, remind
source: Trail of Bits skills | plugins/insecure-defaults/README.md, plugins/insecure-defaults/references/fallback-secrets.md, plugins/insecure-defaults/references/default-credentials.md, plugins/insecure-defaults/references/fail-open-security.md, plugins/insecure-defaults/references/weak-crypto.md, plugins/insecure-defaults/references/permissive-access.md, plugins/insecure-defaults/references/debug-features.md
licence: CC-BY-SA-4.0
changed: Shortened and rewritten for Jarvis's own tools and for one reader instead of a chain of agents. The six kinds, "report when / skip when" and the order of doubt are kept in new words; the code examples were made shorter, and the steps about leaked keys and the report for the owner are new.
---

# Insecure defaults

Many break-ins need no clever attack: the program simply runs with a password from the source code, or with a protection that is off until somebody turns it on. This guide finds those places and throws out the harmless ones.

**Only for projects of the owner, or ones he may check.** It reads files. It tries no password, opens no server of other people and attacks nothing.

## 1. Know the project

`list_folder`, then `read_file` for the readme, the list of packages, settings files and the files for putting it online (Dockerfile, compose files, workflow files). Note:

- What is it written in, and with what framework? Will it run on the internet, or only on this laptop?
- Files such as `.env` and key files stay closed to you on purpose. Never look for a way around that: ask the owner whether a setting has a value there, never what it is.
- How does it read settings? Look for a helper of its own such as `getSetting("X", "fallback")`: it hides fallbacks from an ordinary search.

## 2. Search, one kind at a time

`find_files` with `containing` looks for one text inside files. Give it the folder and max 100: it shows only 20 places otherwise, leaves out folders that begin with a dot and files over 2 MB, and does not read every kind of file. What it cannot search goes under "Not looked at". Make several short searches, then read the lines around every hit with `read_file`. The words below are only a start: add those of this language and framework. Collect first, judge later.

| Kind | Look for | Report when | Leave out when |
|---|---|---|---|
| Fallback secrets | `SECRET`, `TOKEN`, `KEY`, `getenv`, `environ.get`, `process.env`, `ENV.fetch` followed by a default | the program **runs** with the built-in value, and it signs, encrypts or opens something | it stops when the setting is missing; the value is random at each start; it is only a cache key |
| Built-in accounts | `admin`, `password`, `seed`, `bootstrap`, `://user:pass@` | somebody can really sign in with it | it stands in a readme or a test; the account is created switched off or must change its password first |
| Protection off by default | `REQUIRE_AUTH`, `VERIFY`, `ENABLE_`, `DISABLE_`, `ALLOWED_ORIGINS` | with **no** setting the protection is off | the unset state is the safe one; nothing ever reads the switch |
| Weak encryption | `md5`, `sha1`, `DES`, `ECB`, `Math.random`, `random.` | it protects passwords, tokens, signatures or private data | it is for checksums, cache keys or shuffling |
| Open access | `public-read`, `0o666`, `777`, `Allow-Origin`, `0.0.0.0` | somebody gets in who should not | it is public on purpose, or another wall stands in front |
| Debug on | `DEBUG`, `traceback`, `stack`, `introspection`, `e.getMessage` | inside details reach visitors or an open port | they go only into a log that visitors cannot read |

Two shapes, judged differently:

- **With a setting:** `env.get("KEY", "dev")` runs with "dev", which is a finding. `env["KEY"]` stops without it, which is right.
- **Without any setting:** it is unsafe as written. That it "cannot be configured" is no excuse.

Read the default, not the name: `REQUIRE_AUTH` with the default `false` requires nothing.

## 3. Doubt every hit

Try to prove yourself wrong, in this order. Stop at the first step that clears it, and write down why.

1. Does this file run for real? Tests, examples and packages of others do not count, unless the owner asked for exactly those.
2. Is the unsafe value the one that is used when nothing is set?
3. Is the value really unsafe for what it does here?
4. Does it reach a decision about safety? Name the line where it is used: the sign-in, the signature, the answer to a visitor.
5. Do the files for going online always set it? Always set makes it less urgent, but it stays a finding. Not set, or not known, makes it urgent.

You cannot follow it to a line in step 4: it is not a finding. Put it under "Not sure".

## 4. How bad

- **Critical:** somebody on the internet can sign in, forge a session or read private data, and nothing sets the value safely.
- **High:** the same, but one more thing must go wrong first.
- **Medium:** it helps an attacker, for example error pages with inside details.
- **Low:** only on this laptop, or always set safely when online.

## 5. Tell the owner

Never read out or repeat a real password or key. Say where it stands and what kind it is, and nothing of the value itself. Only for a long key of a service the known beginning may stand there (`AKIA...`); of a password never a single letter.

Start with the worst one in a sentence anybody understands: "Anyone who has seen the code can sign in as administrator." Then, with `show_card` when there are several:

- how bad · file:line · what somebody could do · the safe version. The safe version is mostly: stop at the start with a clear message when the setting is missing.
- **Ruled out:** how many hits you cleared, and the main reasons.
- **Not looked at:** kinds, folders or languages that you did not search. No finding is no proof that a project is safe: this looks at defaults, not at every hole. It also does not read old versions in git.

## 6. Repair

- **A real key or password was in the code:** taking it out is not enough, because it stays in old copies and in git. The owner must make a new one at the service it belongs to and cancel the old one. Say this first. He does that himself; offer a `remind`.
- Code: offer it once, then `change_project` with the exact findings (`look_at_project` first when it does not know the folder). He sees every line before it is saved. Warn him when the program will no longer start until a setting is made, and say which one.
- Then read the changed places again and go through step 3 once more. Offer to keep the open points with `save_note`, without any key in it.
