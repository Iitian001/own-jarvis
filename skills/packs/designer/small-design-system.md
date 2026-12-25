---
name: small-design-system
title: Small design system
description: Take the colours, type, spacing and parts that a page or app already uses, reduce them to a small fixed set with names and rules, and bring the page in line step by step. For an existing project that looks uneven or is growing.
gives: A file with the named values, one page of rules, a sample page that shows them, and a list of what was joined with what.
words: small design system, design system from, design system for my existing, collect my colours, collect my colors, too many colours in, too many colors in, too many fonts in, make style guide, create style guide, style guide for, style guide from, brand guide from, design tokens, make look consistent, make design consistent, make pages consistent, make app consistent, inconsistent design, pages look different, same look on all pages, same style on all pages, sab page ek jaisa, ek jaisa design
example: Make a small design system from my shop page, it has too many colours
agents: change
tools: use_skill, project_status, list_folder, read_file, look_at_project, build_project, change_project, open_project, screen_look, run_command, calculate, show_card
source: gstack | plan-design-review/SKILL.md, plan-design-review/sections/review-sections.md
source: Anthropic skills | skills/theme-factory/SKILL.md, skills/frontend-design/SKILL.md
licence: Apache-2.0, MIT
changed: From the sources come the idea of a named palette with a type pairing, a compact set of values and changes that point to a name. Counting, joining, the limits, the file and the way into the project step by step are written new for Jarvis. Ready themes are left out: the values come from the owner's own page. gstack's measuring tool and design consultation, which go back to other authors, were not used.
---

# Small design system

You do not invent a new look. You find the one that is there, take out the noise, and give the rest names. The best result is boring: fewer values, and nobody notices a change except that it looks calmer.

A new look is the job of the skill `design-craft`. Its part `design-systems` is for large systems with teams and versions; here one page of rules is enough.

## 1. Count what is there

Find the folder (`project_status` for a project of the workshop), then `list_folder` and `read_file` for the style files and the pages. Look at two or three pages with `open_project` and `screen_look` with a picture: the eye decides later which value is the real one.

Write down each value **with how often it is used and for what**:

| Kind | Also look for |
|---|---|
| Colours | hex, rgb, hsl, names, gradients, shadows |
| Type | families, sizes, weights, line heights |
| Space | margin, padding, gap |
| Shape | corners, borders, shadows |
| Motion | durations and curves |
| Parts | buttons, fields, cards, menus, messages: how many versions of each |

Up to about five files you count by reading. For more, offer one command with `run_command`, which only reads; he sees it and allows it. For colours, in the folder of the project:

```
Get-ChildItem -Recurse -Include *.css,*.html,*.jsx,*.tsx,*.vue | Where-Object { $_.FullName -notmatch 'node_modules|dist|build' } | Select-String -Pattern '#[0-9a-fA-F]{3,8}\b' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object { $_.Value.ToLower() } | Group-Object | Sort-Object Count -Descending | Select-Object -First 40 Count,Name
```

It also finds ids of links such as #add; leave those out. Never write a number you did not count: "about 20 greys, I read 3 of 9 files" is right.

Are there variables or a theme file already? Then these names stay, and you only fill the gaps.

## 2. Join

Go through each kind and decide: **keep**, **join with** another, or **ask**.

- Two values that nobody can tell apart side by side become one. The one used more often wins, except when it fails the contrast.
- A value used once is mostly a slip. If it carries a meaning (the red of an error), it stays.
- The colour of his logo and brand is never changed or joined.
- Text on its ground needs 4.5 to 1. The formula for `calculate` is in the skill `accessibility-check`.

Aim for:

| Kind | At most |
|---|---|
| Colours | ground, surface, text, quiet text, line, accent, text on accent; plus good, warning, error |
| Families | 2, and one with equal widths if there is code or numbers |
| Sizes | 6, each clearly larger than the one before (about 1.2 times or more) |
| Weights | 3 |
| Spaces | 7 from one row: 4, 8, 12, 16, 24, 40, 64 |
| Corners | 2, and round |
| Shadows | 2 |
| Durations | 3 |

The row for spaces is a proposal. If his page lives on 5 and 10, take 5 and 10.

Real decisions, such as two brand blues both used a lot, are his: one question, with your proposal.

## 3. Name

Names say **what it is for**, not how it looks: `--text-quiet`, not `--grey-3`. Then a dark version can come later without new names.

```
:root {
  --ground: #fbf7ef;  --surface: #ffffff;  --line: #d9d0c0;
  --text: #2a2118;    --text-quiet: #6a5d4d;
  --accent: #9c3d1f;  --on-accent: #ffffff;
  --size-1: .875rem;  --size-2: 1rem;  --size-3: 1.25rem;
  --space-1: 4px;     --space-2: 8px;  --space-3: 12px;
  --corner: 6px;      --quick: 150ms;
}
```

These values are only an example of the form. Yours come from his page.

## 4. Rules, on one page

A file `DESIGN.md` in the project, short enough that people read it:

1. **What it is:** two sentences on how it should feel, from what is there.
2. **Values:** the table with name, value, what for, what not for ("accent: only for things one can press").
3. **Parts:** button, field, card, message and what else really occurs. For each: when to use it, which values, and all its states: normal, hover, keyboard, pressed, off, waiting, wrong.
4. **Do and do not:** at most 6 lines, each from a real case in his project.
5. **A new value:** only when no name fits, with the reason in this file.

No part that the project does not have. No rule without an example in it.

## 5. Show him before you change

`show_card` with the result: "34 colours become 9, 11 sizes become 6", the table old value to new name, and everything that will look **different**, not only have another name. That list matters most. Wait for his yes.

He wants to see it: a sample page by `build_project` that shows the colours with names and contrast, the type sizes, the spaces and every part in its states, with his real words. Give it all values exactly.

## 6. Bring it in, in small steps

Each step is one `change_project`, and the project works after each one:

1. The values and `DESIGN.md` are added. Nothing uses them yet, nothing looks different.
2. Colours: old values out, names in.
3. Type, then space, then corners and shadows.
4. Parts: several versions become one, the most used part first.

Write into every request: which values become which name, which files, and "nothing else, no new look". After each step `open_project` and compare with the pictures from the beginning. Something looks different that was not on the list: repair it before the next step.

A folder of his own: he sees every changed line each time. A page that only exists on the internet: give him the file and the table, you cannot change it there.

## 7. Tell him

- Before and after in numbers, and what looks different now.
- Which pages and files you did **not** go through.
- What he decided, and what is still open.
- How to use it from now on: "Say: build the contact page with the values from DESIGN.md."
