---
name: leaked-secrets
title: Leaked secrets
description: Look for real passwords, API keys and tokens in the owner's project and its git history, and help him when one got out. Also before a project is made public. Never shows a key.
gives: A list of places with a secret (kind, file, line, never the value), and for each the steps in the right order until the old one no longer works.
words: leaked secrets, leaked key, leaked my api key, leaked my password, secrets in code, api key in code, keys in my code, api key on github, pushed my key, pushed my env file, committed my password, key in git, make my repo public, scan for secrets, api key leak ho gayi, key github par chali gayi, passwords in my repo, passwords in my project, keys in my repo, api keys in my project
example: Check Documents/my-shop for leaked secrets before I make the repo public
tools: list_folder, find_files, read_file, run_command, look_at_project, change_project, show_card, save_note, remind
source: Trail of Bits skills | plugins/open-sourcing/skills/open-sourcing/SKILL.md, plugins/static-analysis/skills/semgrep/references/rulesets.md
licence: CC-BY-SA-4.0
changed: The step "look for secrets before anything else" of a guide for publishing projects was made into a guide of its own. Kept: the whole history counts, a cancelled key does not make a history clean, and a fresh project is safer than rewriting. New: how to search without showing a key, the order when a key is out, and the talk with the owner.
---

# Leaked secrets

A secret that was public for a minute counts as known: programs watch new code on the internet all the time. Taking it out of the file does not help. Only one thing does: **the old one must stop working.**

## Three rules

1. **Never show a value**, not spoken, not on a card, not in a note. Say kind, file and line. Of a long key only the known beginning of its service may stand there (`AKIA...`), of a password not a single letter.
2. **Never try whether a key works.** That is the owner's decision at the service, and using somebody else's key is forbidden.
3. Only projects of the owner, or ones he may check.

## A key is already out? Start here

In this order. The service comes before the code:

1. **Which service, and what can the key do?** Money, mail in his name, all customer data, or only reading the weather.
2. **Make a new key, change over, cancel the old one.** He does it himself in his account at the service; never ask him to type a key into the chat. When it can cost money or open customer data, cancel the old one **at once**, even if something stops for a while. Otherwise: new key in, see that it works, then cancel the old.
3. **Look at what was done with it:** last use, bills, new users, new rules, mails sent. Strange things there: load the skill `incident-first-hour`.
4. **Then the code:** the value out, the name of a setting in.
5. **Then the history** (below).

Where else does the same key stand: hosting, the build at GitHub, the laptop of a helper, a second project? Those stop too when it is cancelled. Make the list before, if there is time.

## Look for them

**The files now.** `find_files` with the folder, max 100 and `containing`, one text at a time (it leaves out folders that begin with a dot and files over 2 MB, so say that): api_key, apikey, secret, token, password, passwd, "BEGIN PRIVATE KEY", "BEGIN RSA", and addresses with a name and password in them. Beginnings that services use: `AKIA` (Amazon), `ghp_` and `github_pat_` (GitHub), `sk_live_` (Stripe), `sk-` (AI services), `xoxb-` (Slack), `AIza` (Google). This list gets old, so it is only a start. Then read the lines around each hit with `read_file`.

`.env`, key files and similar stay closed to you on purpose. That is right: a secret belongs there. What matters is whether git knows the file:

```
git ls-files
git check-ignore -v .env
git log --all --oneline -- .env
```

The first shows every file git keeps, by name only. The second prints a line when `.env` is left out, as it should be. The third prints lines when it was **ever** saved. Run each with `run_command` in the folder; the owner sees and allows it.

**The history.** Old versions keep everything. With Gitleaks installed (`gitleaks version`):

```
gitleaks git --redact --no-banner .
gitleaks dir --redact --no-banner .
```

The first reads the history, the second the files. `--redact` keeps the values out, so never leave it away. The end code 1 means "found something" or an error: read the text. Without the program, look for a known beginning: `git log --all --oneline -S "AKIA"` names the versions and shows no value. Do not use `git log -p` or `git show` for this, because they print the key. Installing a program: only when he wants it.

**Around the code**, by his own look: pictures of screens, notes in the readme, old releases, texts of issues, records of the build.

## Real or harmless

| Real until shown otherwise | Mostly harmless |
|---|---|
| long random text next to the name of a service | `your-key-here`, `changeme`, `xxx` in an example file |
| the same value in a file for going online | made-up values in a test that never leave it |
| a "test" key for a service that is really reached | public keys made for the browser, such as `pk_live_` of Stripe |

A key made for the browser can still cost money when it is not limited to his own site: have him check that at the service. "It is only the test system" is no reason to leave it, and neither is "the project is private": more people get in later.

## The history: clean or start new

- **Never was public:** cancel the key, take it out of the code, done. The dead value in old versions is ugly, not dangerous.
- **He wants to make it public and it ever held a secret or data of customers:** the safe way is a **new** project with only the present files, and the old one stays private. Rewriting history is easy to get wrong and does not reach copies, forks and saved builds.
- **It is public already:** cancel the key. Rewriting is only tidying up, for later. Do not start it yourself.

A cancelled key does not make a history fit for the public: names of servers, inside addresses and data of customers stay readable.

## So that it stays closed

Offer it once, through `change_project`, with every line shown:

- the value comes from a setting, and the program stops with a clear message when it is missing
- `.env` stands in `.gitignore`, and `.env.example` has only the names
- the service: a key that may do only what is needed, with a limit on cost and an end date
- at GitHub: secret scanning and push protection; he switches them on in the settings of the project

## Tell the owner

The most urgent first: "Your payment key is in the code, and that project is public. Cancel it now, before we do anything else." Then `show_card`: kind · file:line or version · public or not · what to do · done or open. Below: what you searched, and what you did not (history without a scanner, pictures, records of the build). Offer `remind` for a key he cannot change today, and `save_note` for the list without values.
