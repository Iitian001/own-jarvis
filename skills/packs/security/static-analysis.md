---
name: static-analysis
title: Static analysis
description: Let Semgrep or CodeQL, if installed, search a project of the owner for security holes, then sort real findings from false alarms. Also reads finished result files (SARIF). Helps to install one when he wants it.
gives: The few alarms that are real, each checked in the code, the number ruled out with reasons, and honestly which rules ran, failed or saw no files.
words: static analysis, semgrep, codeql, run semgrep, run codeql, security scanner, scan my code, scan my project, scan my repo, code scanner, sarif, sast, read the scan results, code scan karo, project scan karo
example: Scan Documents/my-shop with Semgrep
tools: list_folder, find_files, read_file, make_folder, run_command, web_search, change_project, look_at_project, show_card, save_note, use_skill
source: Trail of Bits skills | plugins/static-analysis/skills/semgrep/SKILL.md, plugins/static-analysis/skills/semgrep/references/rulesets.md, plugins/static-analysis/skills/semgrep/references/scan-modes.md, plugins/static-analysis/skills/codeql/SKILL.md, plugins/static-analysis/skills/codeql/workflows/build-database.md, plugins/static-analysis/skills/codeql/references/ruleset-catalog.md, plugins/static-analysis/skills/sarif-parsing/SKILL.md, plugins/fp-check/skills/fp-check/SKILL.md
licence: CC-BY-SA-4.0
changed: Three long guides with scripts were cut down to single commands that the owner sees one by one, for PowerShell on Windows. Kept: a plan he agrees to, no usage reports, results outside the project, failed parts are named, and no findings is no proof. The rule sets by other companies, the paid version and the helper scripts are left out.
---

# Static analysis

A scanner finds patterns fast and never gets tired. It also does not understand what the program is for. So it finds places, and you decide.

Only projects of the owner, or ones he may check. The scan reads. Never add an option that changes files, such as `--autofix`.

## 1. What is there

Look into the folder with `list_folder`: which languages, about how many files? Then `run_command`, each one shown to the owner:

```
semgrep --version
codeql version
```

| | Semgrep | CodeQL |
|---|---|---|
| Good for | a first quick look, many languages, code that does not build | following a value through many functions |
| Needs | nothing more | first builds a database; Java, C#, Go and C++ mostly need a build |
| Time | minutes | many minutes, sometimes longer than a command here may run |

**None is there:** say it, and offer two ways. One: `secure-code-review` now, without a scanner. Two: he installs Semgrep. On Windows it was still called beta when this was written, and needs Python; look up today's steps at docs.semgrep.dev with `web_search`. Install only with his yes. CodeQL is free only for some uses, such as open source; private code can need a paid licence. Look up the present terms and tell him **before** he uses it.

A result file (`.sarif`) is already there: go to step 4.

## 2. The plan, and his yes

"Scan it" is not yet a yes to a plan. Say in three lines: which folder, which rule sets, where the results go, about how long. And: Semgrep fetches its rules from the internet; the code stays on the laptop.

Rule sets for Semgrep: always `p/security-audit` and `p/secrets`, then those that fit:

| Seen | Add |
|---|---|
| Python | `p/python`, and `p/django`, `p/flask` or `p/fastapi` |
| JavaScript, TypeScript | `p/javascript`, `p/typescript`, and `p/react`, `p/nextjs`, `p/express` or `p/nodejs` |
| Java, Go, PHP, Ruby, C# | `p/java`, `p/golang`, `p/php`, `p/ruby`, `p/csharp` |
| a web app | `p/owasp-top-ten` |
| Dockerfile, GitHub workflows, Terraform | `p/dockerfile`, `p/github-actions`, `p/terraform` |

Names can change. One that is not found: say so, and go on without it.

Results go **outside** the project, or they end up in git: `make_folder` for `Documents/Security scans/<project> <day>`.

## 3. Run

**Semgrep**, with `run_command` in the folder of the project and up to 600 seconds. Put in the real path:

```
$env:PYTHONUTF8 = '1'
semgrep scan --metrics=off --config p/security-audit --config p/secrets --config p/python --sarif --output "C:\full\path\results.sarif" .
```

- `--metrics=off` belongs into every line: without it usage data can go out. Never use `--config auto`, which needs that data.
- Run out of time: one rule set after the other, or one folder after the other.
- Read the summary: files scanned, rules run, files skipped, errors. Files over 1 MB are left out unless told otherwise. "0 files" means nothing was checked.

**CodeQL**, two commands. Example for Python; `javascript` covers TypeScript too:

```
codeql database create "C:\full\path\db" --language=python --source-root=.
codeql database analyze "C:\full\path\db" --format=sarif-latest --output="C:\full\path\results.sarif" codeql/python-queries:codeql-suites/python-security-extended.qls
```

- Always name the suite with `.qls` as above. The name of the pack alone can leave rules out in silence.
- The packs may be missing: `codeql pack download codeql/python-queries`, with his yes.
- A finished database is not yet a good one. Does the number of files it took in fit the project? A build from an old cache takes in nothing and still says "success".
- Longer than ten minutes: give him the two lines for his own PowerShell window, and go on with the result.

## 4. Read the result

SARIF is JSON. First count, then read. This only reads the file:

```
$s = Get-Content -Raw -Encoding UTF8 "C:\full\path\results.sarif" | ConvertFrom-Json
$r = @($s.runs | ForEach-Object { $_.results })
"Alarms: $($r.Count)"
$r | Group-Object ruleId | Sort-Object Count -Descending | Select-Object Count, Name | Format-Table -AutoSize
$r | Select-Object -First 40 | ForEach-Object { $p = $_.locations[0].physicalLocation; "$($_.level) | $($_.ruleId) | $($p.artifactLocation.uri):$($p.region.startLine)" }
```

An empty level does not mean harmless: CodeQL writes the level at the rule, not at the alarm. The part with secrets can hold real values. Never repeat them, and load `leaked-secrets`.

## 5. Sort

Groups first: one rule with 80 hits is one question, not 80. Start with sign-in, commands, queries, file paths and secrets. Tests, samples and packages of others go to the end.

Read each place with `read_file` and decide:

1. Can an outsider reach this line, and does he choose the value? Follow it back to where it comes in.
2. Does something before it already stop it?
3. What does he gain that he did not have?

- **Real:** all three answered with file and line.
- **False alarm:** say which one fails. One reason can clear a whole group only when you looked at each place in it.
- **Not sure:** say what is missing.

More than about 30 places: do the worst 30, and say how many you did not look at. Do not write a note into the code that silences an alarm, unless he decides it, with the reason next to it.

## 6. Tell the owner

"The scanner raised 46 alarms. Three are real, and one is serious: ..." Then `show_card`: how bad · file:line · what somebody could do · repair. Below, always:

- **Ran:** program with version, rule sets, number of files
- **Failed or left out:** rule sets, languages, large files
- **Ruled out:** how many, with the main reasons. **Not looked at:** how many

No alarms: first check that files and rules were really counted. Then say "the scanner found nothing", not "the code is safe". It does not see missing rights checks, which are the most common hole; that is work for `secure-code-review`.

Offer repairs through `change_project` (`look_at_project` first for a new folder), then run the same rules again and compare. `save_note` for the summary.
