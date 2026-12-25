---
name: tests-that-catch
title: Tests that catch
description: Write tests that fail when something real breaks, or judge the tests a project has. Use when tests are missing, after a repair, before a big change, or when tests are green and faults still get through.
gives: A short list of what must be protected, the tests for it with proof that each one can fail, and an honest list of what stays unprotected.
words: write tests, write tests for, write tests for the, write tests for my, write a test, add tests, unit test, test coverage, tests for my code, tests for my project, missing tests, are my tests good, check my tests, test cases, tests likho, test case banao, code ke tests, has no tests, have no tests, there are no tests
example: Write tests for the price part of Documents/my-shop
agents: change
tools: list_folder, find_files, read_file, run_command, look_at_project, change_project, show_card
source: gstack | test-audit/SKILL.md, ship/sections/test-coverage.md, ship/sections/tests.md
source: Cloudflare skills | skills/durable-objects/references/testing.md
licence: Apache-2.0, MIT
changed: Shortened and rewritten for one owner and Jarvis's own tools. The four questions before a test, the list of worthless tests, the proof that a test can fail and the rule about zero tests come from gstack; the advice on testing through the real entrance and on separate data from Cloudflare. Scores, cards, scripts and commands of the sources are left out.
---

# Tests that catch

A test is worth something when it goes red for a fault that would hurt somebody. The number of tests and a percentage are not the goal.

## 1. See what is there

- `list_folder` and `read_file`: how does this project test? Look for a "test" line in `package.json`, for `pytest.ini`, `pyproject.toml`, `go.mod`, a folder called test, tests or spec. Use what it has. A new test package only when there is none, and only with the owner's yes, because it must be installed.
- Read two existing tests, so that new ones look the same.
- Offer to run the tests once with `run_command` before anything changes. Then nobody can blame old red ones on you.

## 2. Decide what to protect

Read the code to be tested completely, and who calls it. List the ways through it: every "if", every error, every answer from outside. Then take them in this order and stop when the rest would hurt nobody:

1. money, rights and sign-in, deleting, saving, sending
2. faults that already happened once
3. promises to others: an address of the interface, a file format, a setting
4. rules with limits: dates, rounding, discounts, ages
5. what a person does: press twice, go back, empty list, a very long text, no connection

Before each test answer four questions. No answer, no test.

- What behaviour, visible from outside, does it protect?
- Which likely mistake makes it go red?
- Why does no existing test notice that already? Often one more line in an existing table of cases is enough.
- Does it need a back door in the program that only the test uses? Then test through the real entrance instead.

## 3. Write them

- One test, one promise. The name says it: "refuses a refund without a reason".
- Three parts: prepare, do, compare. Compare with a value you worked out by hand, never with one copied from what the program prints now.
- For every right case one that must be refused, and the edge on both sides: 17, 18, 19.
- Test the result, not the way there. A test that breaks when the inside is tidied up, while the result stays the same, is a bad test.
- Replace only what is outside: the clock, chance, the network, payment, mail. Never the part you are testing. Say what a stand-in does **not** prove.
- Each test brings its own data and cleans up, and passes alone and in any order. Never use the real database, real mail or real money.
- No waiting for a fixed number of seconds. Wait for the thing itself, or set the clock.

Write them with `change_project`: name the folder, the promises, the cases with the expected values, "tests only, leave the program as it is". The owner sees every line first. If it does not know the folder yet, `look_at_project` comes first.

## 4. Prove that they can fail

A test that was never red proves nothing.

- For a repair: the test must be red with the old code, **in its own comparison**, not because of a wrong path or a missing package. Then green with the repair.
- For old code that works: ask to turn one condition round for a moment, run, see red, and put it back exactly. Check with `git diff` that nothing is left over.
- Read the summary line. "0 tests", "no tests found" or "skipped" with a friendly end is **not** green.
- Run the whole group once more at the end.

A red test: find out whether the program, the test, an assumption or the surroundings is wrong. Never loosen, skip or delete it to get green.

## 5. When the question is "are my tests good?"

Change nothing. Look for tests that protect nothing:

- no comparison at all, or only "it does not crash"
- it compares a value with itself or with a copy of the same list
- it replaces the very part it wants to test
- it only looks whether some text stands in the source code
- the same promise a third time
- code in the program that only tests use

Keep a test, even when it looks dull, when it guards a promise to others, a file format, data moved from old to new, security or a default setting. Propose removals in small groups with the reason and what still protects that spot. Nothing goes without his yes.

## Tell the owner

Spoken: what is protected now, whether a test found a real fault, and the biggest gap. On a card (`show_card`) when there are more than three:

- promise · test · seen red: yes or no
- how many ran, how many passed, with the command
- **Still unprotected**, most dangerous first, and what stand-ins do not prove

A fault in the program found on the way is reported separately, not repaired silently.
