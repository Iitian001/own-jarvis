---
name: secure-code-review
title: Secure code review
description: Review the owner's own code, or one change to it, only for security. Follows what an outsider can send to where it does harm, tries to disprove every finding, and says who could do what. Use for "is my code secure" or "security review".
gives: Proven security holes, worst first, each with the way in, file and line, the harm and the smallest repair, plus what was ruled out and what was not read.
words: secure code review, security review, security audit, review my code for security, check my project for security, security check of my project, is my code secure, security holes, find vulnerabilities, vulnerabilities in my code, can my code be hacked, security bugs, security check karo, code safe hai kya, code secure hai kya
example: Do a security review of Documents/my-shop
agents: change
tools: list_folder, find_files, read_file, run_command, look_at_project, change_project, show_card, save_note, use_skill
source: Trail of Bits skills | plugins/differential-review/skills/differential-review/SKILL.md, plugins/differential-review/skills/differential-review/adversarial.md, plugins/fp-check/skills/fp-check/SKILL.md, plugins/fp-check/skills/fp-check/references/gate-reviews.md, plugins/fp-check/skills/fp-check/references/false-positive-patterns.md, plugins/fp-check/skills/fp-check/references/bug-class-verification.md, plugins/sharp-edges/skills/sharp-edges/SKILL.md, plugins/variant-analysis/skills/variant-analysis/SKILL.md
licence: CC-BY-SA-4.0
changed: Four texts joined into one short review for a single reader and Jarvis's own tools. Risk first, the attacker model, the gates against false alarms and the search for look-alikes are kept in new words. Agents, scripts, attack code and the parts about smart contracts are left out.
---

# Secure code review

One question only: what can somebody do here that he should not be able to do? Ordinary bugs belong to the skill `code-review`. Settings that are unsafe when nobody sets them belong to `insecure-defaults`. Say so when the owner needs those too.

**Only code that is the owner's, or that he may check.** Not clear from what he said: ask once. This guide reads. It attacks nothing, and it writes no working attack.

## 1. The map

`list_folder`, then `read_file` for the readme, the list of packages and the main file. Write down in a few lines:

- **Ways in:** addresses of the server, forms, uploads, messages from other services, files it opens, options on the command line.
- **What is worth protecting:** accounts, private data, money, keys, the computer it runs on.
- **Who gets in:** a stranger, a signed-in user, an administrator. For each: what may he do?

A change instead of a whole project: in the folder of the project, `run_command` with `git diff HEAD`, or `git diff main...HEAD` for a branch. The owner sees and allows each command. Read what was **taken away** first: a removed check is worse than a new line. `git log -S "text of the removed check" --oneline` shows why it was once added. If the reason was a security repair, the old hole may be open again.

Choose by risk, not by size: a change of two lines in the sign-in goes before 500 lines of layout. Under about 20 files read all. With more, read first what handles sign-in, rights, money, input from outside, files, commands and encryption, and name what you left out.

## 2. Follow the input

From each way in, follow the value by hand to where it does something. Open every function it passes; a name like `checkUser` is no proof that it checks.

| It ends in | Hole when | Safe when |
|---|---|---|
| a database query | text is glued into the query | values are passed apart from the query |
| a command | it goes through a shell | a fixed program with a list of arguments |
| a page | it is put in as raw HTML | the framework escapes it, for this very place: text, attribute, link or script |
| a file path | `../` or a full path gets through | the path is worked out first and then checked to be inside one folder |
| a web request by the server | the visitor chooses the address | a list of allowed hosts, also after a redirect |
| loading an object (`pickle`, `unserialize`, `ObjectInputStream`) | a visitor chooses the bytes | a plain format such as JSON, with its fields checked |

Then the holes that need no strange input:

- **Whose record is it?** Every read, change and delete by number: is the owner of the record checked on the server? Compare the neighbours: when four of five functions check, look at the fifth.
- **Who are you?** All ways to sign in, reset a password and stay signed in, not only the main one.
- **What if it is empty?** Key, password, limit or time set to `""`, 0, -1 or missing. Does the check then say yes?
- **What if it fails?** An error in the check must end in no. Look for a `catch` that goes on.
- **Encryption:** home-made, random numbers from `Math.random` or `random`, secrets compared with `==`, a check of a signature whose answer nobody uses.

## 3. Try to prove yourself wrong

Say the finding in one sentence first: "**Somebody with** ... **can** ... **and so gets** ...". When you cannot fill it in, it is not a finding. Then all of these must hold:

1. **Reach:** the way from outside to this line is there, each step with file and line. Not only in tests or in code nobody calls.
2. **Control:** the outsider really chooses the value. A constant, or a setting only the owner can write, does not count.
3. **No guard before:** you read the callers. No check, type or framework already stops it. A guard that you only suppose does not count: find it.
4. **More than before:** he gains something he did not have. Who must already be administrator to do it gains nothing.
5. **Real harm:** data, money, rights or a service that stays down. A crash that only hits himself is an ordinary bug.

One gate fails: put it under "Ruled out", with the reason in half a sentence. You cannot decide one: "Not sure", with what would settle it. Strange-looking code is a reason to look, never a finding by itself. Be as strict with "critical": models see it too often.

Proof is the path in the code and, at most, a harmless example value in words. No attack program, and nothing tried on a running server.

## 4. Look for its brothers

A proven hole is rarely alone. Name the cause ("the order is loaded without its owner"), not the place. Search the **whole** project with `find_files`, `containing` and max 100 (it shows only 20 places otherwise, and leaves out folders that begin with a dot and files over 2 MB): first the exact call, then the same kind of call under other names. More than half of the hits are noise: you searched too widely, go one step back.

## 5. How bad

- **Critical:** a stranger gets in, reads or changes other people's data, or runs his own code.
- **High:** the same for any signed-in user, or for a stranger under a condition that is often true.
- **Medium:** needs luck, a rare setting or the help of a victim.
- **Low:** helps a little with something else.

No test covers the place: say so, because the repair can be lost again unnoticed.

## 6. Tell the owner

First one spoken sentence: how many, and the worst in plain words. Then `show_card`:

- each hole: how bad · file:line · who can do what · the smallest repair
- **Ruled out:** what looked bad and is not, with the reason
- **Not read:** folders, packages of others, settings of the server. "I found nothing" is never "it is safe".

Never repeat a real key or password. Found one: load `leaked-secrets` with `use_skill`.

Offer the repair once: `look_at_project` when the folder is new, then `change_project` with the exact findings and nothing else. He sees every line first. Afterwards go through step 3 again with the new code, and ask for one test per hole that fails without the repair. For a written report load `security-report`. `save_note` when he wants to keep the list.
