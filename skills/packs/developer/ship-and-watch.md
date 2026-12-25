---
name: ship-and-watch
title: Ship and watch
description: Bring a finished change online with care. Checks tests, open faults, secrets and the way back before it goes out, asks for the final yes, then looks at the live site and compares it with before. For deploys and releases.
gives: A go or no-go with reasons, the exact command he allowed, what the live site shows afterwards compared with before, and the way back.
words: ready to ship, deploy my, deploy this, deploy the site, put it online, put my website online, go live, release my, release a new version, publish my website, push to production, roll back, after the deploy, live kar do, website live karo, online karna hai, ship this change, ship this version, ship my change, ship my app, ship my site, ship my code, put my site live, put my website live, put my app live, put my page online, put my app online, put my shop online
example: Ship my change in Documents/my-shop and watch the site afterwards
tools: list_folder, read_file, find_files, run_command, read_page, screen_look, screen_do, show_card, save_note, watch, remind, use_skill
source: gstack | land-and-deploy/sections/readiness-gate.md, land-and-deploy/sections/canary.md, canary/SKILL.md, ship/sections/change-check.md, ship/sections/tests.md
source: Cloudflare skills | skills/wrangler/SKILL.md
licence: Apache-2.0, MIT
changed: Rewritten for one owner with one laptop. The questions before the release, the harm that cannot be undone, comparing with a picture from before and counting only what shows twice come from gstack; naming the target and the limits of a rollback from Cloudflare. Merge queues, pull requests, automatic releases and reports for teams are left out.
---

# Ship and watch

Shipping is done when the live site works, not when the command ends. Three parts: ready, out, watch. The owner says the final yes. You never decide that alone.

## 1. How does it go online here?

Find out, do not guess: readme, `package.json` scripts, `wrangler.jsonc`, `wrangler.toml`, `cloudflare.config.ts`, `vercel.json`, `netlify.toml`, `Dockerfile`, the folder `.github/workflows`. Answer four things:

- What starts it: a command, or a push to a certain branch? Then the push **is** the release.
- Where does it go: a test place or the real one? What is the address?
- Who is signed in there, on which account?
- How does one go back?

Not clear: ask him. For Cloudflare load `use_skill` with "cloudflare-deploy" for the commands.

## 2. Ready?

Run commands with `run_command`, one at a time, in the project's folder. He sees and allows each. Windows PowerShell 5.1 does not know `&&`.

| Check | How | Stops the release |
|---|---|---|
| What goes out | `git status --short`, `git log --oneline -10`, `git diff --stat` against the last release | files nobody expected |
| Tests and build | the project's own commands, now, on exactly this state | red, or "0 tests" when there should be some |
| Known faults | the last review, his notes, "TODO before release" | something critical is open |
| Secrets | names of files in the change such as `.env`, `.pem`, `.key`; words such as "password" in the changed lines | any real one. It must also be changed at its service, because it stays in the history |
| Settings | is every new setting known at the live place? Ask for the name, never for the value | one is missing |
| Data | does it change tables or stored data? | no backup, or the old version cannot live with the new shape |

No tests at all: say so plainly. He may still go, but he should know.

**One sentence about harm:** what would stay broken even after going back? Deleted or rewritten data, mails already sent, money moved, private data shown. If there is something, it needs a backup and a second careful reading of exactly those lines before you say "go".

## 3. A picture from before

Open the live pages that matter (the first page, the main action, one more) in Jarvis's browser with `screen_do` and `screen_look`. Note: does it load, title, main text, how it looks, error messages that are there **already**. Without this nobody can say later what is new.

## 4. The yes

Show a card with `show_card`: what goes out in plain words, where to, which checks are green, what is not checked, how to go back. Your advice: go, wait or no. Then ask. A yes is for this state and this place. If anything changed after it, ask again.

Then one command, and read its whole output. A command that nobody can answer may take its own default answer to a question, so look for lines such as "using default" or "overwriting". Failed: do not repeat it blindly. Look first whether half of it is already out.

Several steps: data first in a form that both versions understand, then the program, and removing old things days later.

## 5. Watch

At once, then again after about five minutes:

- The same pages as before, in the same order. Does the new thing show? An old page may come from a cache: reload once.
- Loads, right title, real content, no error page, the main action works up to the last button.
- Compare with the picture from before. **New** trouble counts, not old trouble.
- One strange load is not yet a fault. Twice in a row is.

If a page fails in `read_page` but works in the browser, that is often a protection against robots, not a fault.

For the next hours offer a `watch` on the public address, for example every 5 minutes with "not contains" and a sentence that always stands on the page. It runs only while the laptop and Jarvis are on, and it is no alarm: a site that does not answer at all is not reported at once. Or a `remind` to look again tomorrow. After a day, offer to end it.

## 6. Trouble

| What you see | Advice |
|---|---|
| Site down, sign-in or payment broken, wrong data | go back first, find out why later |
| One thing broken with a way around | he decides: go back or repair |
| Only looks | repair in peace |

Going back is a command too and needs his yes. It brings back the program, **not** the data. After it, look at the live site again. The cause is work for the skill "find-the-cause".

## Tell the owner

Spoken: "It is live and works", "It is live, but ..." or "I did not send it, because ...". Never "deployed" when you only saw the command end. Written: address, version or commit, time, checks with result, what was not checked, the exact way back. Offer `save_note` with those lines for next time.
