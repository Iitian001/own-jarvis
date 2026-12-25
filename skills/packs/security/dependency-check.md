---
name: dependency-check
title: Dependency check
description: Check the packages a project of the owner uses, also the ones hidden below them. Known holes in the exact versions, abandoned or wrong packages, programs that run while installing, and risky build steps.
gives: A short order of updates, each with package, version, the known hole, the version that repairs it and how hard the step is, and a list of what could not be checked.
words: dependency check, dependency audit, check my dependencies, check the dependencies, update my dependencies, check my packages, supply chain, npm audit, pip audit, is this package safe, is this library safe, outdated packages, vulnerable packages, vulnerable dependencies, packages safe hai kya, package check karo, my npm packages safe, are my packages safe, check the packages
example: Check the dependencies of Documents/my-shop
tools: list_folder, find_files, read_file, read_page, web_search, run_command, look_at_project, change_project, show_card, save_note
source: Trail of Bits skills | plugins/supply-chain-risk-auditor/skills/supply-chain-risk-auditor/SKILL.md, plugins/supply-chain-risk-auditor/README.md, plugins/open-sourcing/skills/open-sourcing/SKILL.md, plugins/agentic-actions-auditor/skills/agentic-actions-auditor/SKILL.md
licence: CC-BY-SA-4.0
changed: The collecting scripts of the source are not part of Jarvis. Their measures (known holes by exact version, abandoned projects, install scripts, publishers, build files) and the rule "not measured is not clean" are kept; the ways to get the numbers with Jarvis's own tools, the order of repairs and the check of a single package are new.
---

# Dependency check

Most of the code in a project comes from strangers. Two rules carry this whole check:

- **Measured, not remembered.** What you know about versions and holes is old. Every statement comes from the list of packages, a registry or a database you read today.
- **Not measured is not clean.** What you could not check stands in the result as not checked. It is neither a danger nor a tick.

Read only: install nothing, and do not start the project. Looking up a package tells the registry its name. A package that only his company has stays out of the search.

## 1. What is used

`list_folder` in the project, then `read_file`:

| Kind | List he wrote | Exact versions |
|---|---|---|
| Node | `package.json` | `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` |
| Python | `pyproject.toml`, `requirements.txt` | `uv.lock`, `poetry.lock`, lines with `==` |
| Go | `go.mod` | `go.mod`, `go.sum` |
| Rust, PHP, Ruby, .NET | `Cargo.toml`, `composer.json`, `Gemfile`, `*.csproj` | the lock file next to it |

No file with exact versions: that is the first finding. Then nobody knows what will be installed tomorrow, and you check a guess. Say so.

Separate what runs for visitors from what is needed only for building. Both count, but the first comes first.

## 2. Known holes

Use one of these, the first that works. For the commands `run_command`, in the folder of the project; the owner sees and allows each. Tell him first: it sends names and versions of his packages to the registry, not his code.

1. **Node:** `npm audit --omit=dev`, then `npm audit` for the rest. It needs `package-lock.json`. Never with `fix`.
2. **OSV-Scanner, if installed** (`osv-scanner --version`): `osv-scanner scan -r .` reads many kinds of lock files.
3. **Python with pip-audit, if installed:** `pip-audit -r requirements.txt`. Without exact versions it works out the packages and can fetch them, so tell him.
4. **By hand:** up to about 15 packages that he named himself. `read_page` with `https://pypi.org/pypi/<name>/<version>/json` has the field "vulnerabilities". For others `https://osv.dev/list?q=<name>` or `web_search` for the name with "vulnerability". Say that the packages below them were not checked.

An ID such as GHSA-... or CVE-...: `read_page` with `https://api.osv.dev/v1/vulns/<ID>` gives which versions are hit and which one repairs it. Compare with the exact version in the lock file. An "error exit" of an audit mostly means that it found something; an empty answer after a network error means nothing was checked.

**Does it matter here?** Search with `find_files` where the package is used. Is the part with the hole used, and can an outsider reach it? "Not used" makes it less urgent, not gone. You cannot tell: treat it as used. The score alone decides nothing.

## 3. Risks without a known hole

For the packages he named himself:

- **Wrong package:** a name one letter away from a famous one, or one that nobody in the code uses. Look at it at once.
- **Abandoned:** marked as deprecated, or the project is archived. An old last release alone proves nothing: small things can be finished.
- **Runs while installing:** `preinstall`, `install` or `postinstall` in the package. `https://registry.npmjs.org/<name>/<version>` shows "scripts", "maintainers" and "deprecated". Some need it (compilers, browsers); a small text helper does not.
- **Not from the registry:** an address of git or a file instead of a version. It can change unseen.
- **One publisher** for something the whole business stands on. The registry says who may publish. People listed on GitHub are something else.

Then the build: `list_folder` on `.github/workflows`, and `read_file` for each file (`find_files` does not look into folders that begin with a dot). Look for:

- steps of others named by `@v1` or `@main` instead of a long fixed commit number
- more rights than needed in `permissions`
- the trigger "pull_request_target" that fetches and runs code of a stranger
- a title or comment written by a stranger that is put straight into a command or into the text for an AI

## 4. One package before he uses it

"Is this package safe?" needs only this: exact name and the official address · last release and whether deprecated · known holes in the newest version · install scripts · who may publish · how many others it brings along. End with yes, yes with a condition, or no, and the reason. Could ten lines of his own do the job? Say so.

## 5. The order

1. A wrong or harmful package that was already installed is an incident: stop, and load the skill `incident-first-hour`. Removing it is not enough, because it could read his keys.
2. Holes that a visitor can reach, repaired by a small step (last or middle number).
3. The same, but with a large step: the first number changes, so something may break. Say what the notes of that version warn of.
4. Replace what is abandoned. Look up that the replacement exists before you name it.
5. The rest at the next normal update.

## 6. Tell the owner

First: "Two of your 34 packages have a hole that visitors can reach. Both are small updates." Then `show_card`: package · now · repaired in · what could happen · small or large step. Below: **checked** (how, when, how many), **could not check** and why, and that this did not read the code of the packages.

Offer the updates once. `change_project` can change the list of versions, with every line shown. Installing goes through `run_command` with his yes: one package at a time, then his tests. Advice for later: keep the lock file in git, install with `npm ci`, and wait some days with brand-new versions unless they close a hole.
