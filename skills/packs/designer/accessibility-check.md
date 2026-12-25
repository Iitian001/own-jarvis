---
name: accessibility-check
title: Accessibility check
description: Test whether people who see badly, are colour blind, use only the keyboard or a screen reader can use a page, site or app: keyboard, names, contrast, zoom, pictures, forms, motion. Gives failures with exact repairs.
gives: A list of barriers with whom each one stops, the exact repair, and what only a person with a screen reader can still find out.
words: accessibility check, check accessibility, test accessibility, accessibility test, accessibility review, accessibility problem, make accessible, is it accessible, website accessible, page accessible, app accessible, wcag, a11y, work with screen reader, people use screen reader, screen reader users, blind people use, colour blind people, color blind people, check contrast, contrast check, contrast of text, check contrast of text, contrast ratio, enough contrast, usable with keyboard, work with keyboard only, disabled people use, andhe log use kar sakte, sab log use kar sake, for disabled people
example: Do an accessibility check of my shop page
agents: change
tools: project_status, open_project, look_at_project, change_project, list_folder, read_file, open_url, screen_look, screen_do, calculate, web_search, show_card, save_note
source: gstack | plan-design-review/SKILL.md, plan-design-review/sections/review-sections.md, ios-design-review/SKILL.md
source: Anthropic skills | skills/frontend-design/SKILL.md
licence: Apache-2.0, MIT
changed: The sources only name the goals (keyboard, screen reader names, contrast, touch size, less motion). The steps, the walk with Jarvis's own screen tools, the contrast formula and the report are written new, with the numbers of the public standard WCAG 2.2, level AA.
---

# Accessibility check

You try the page the way people use it who cannot see it well, cannot use a mouse, or get dizzy from motion. The measure is WCAG 2.2, level AA. The numbers below are from there; the number in brackets is the rule, so he can look it up.

You find barriers. You never say "this page is accessible" or "this fulfils the law": a check like this finds only part of the faults.

## 1. What to test

One page and one task: "find a cake and send an order". Choose the most important one yourself, and say which. Open it: `open_project` for a project of the workshop, `open_url` for a site. For the code: `project_status` tells the folder, then `list_folder` and `read_file`. Without the code you test what can be seen, and give repairs in words.

Never send a form, buy or sign in for the test. Stop before the last button.

## 2. Keyboard

Click on the empty top of the page. Then `screen_do` with the keys `tab`, a few at a time, and `screen_look` with a picture after each group. The line marked *cursor* is where the keyboard is.

- Everything that can be pressed is reached (2.1.1), in the order of reading (2.4.3).
- You **see** where you are (2.4.7), and nothing covers it, for example a fixed bar (2.4.11).
- Menus and windows on top open with `enter` or `space`, close with `escape`, and never hold you (2.1.2). Afterwards the cursor is back where it was.
- With many links before the content there is a "skip to content" (2.4.1).

In the code: `outline: none` without something in its place; `onclick` on a `div` or `span`; `tabindex` above 0. The repair is mostly a real `button` or `a`, not more attributes.

## 3. Names

`screen_look` without a picture lists the controls with role and name. A screen reader works from the same kind of list.

- A button or link with an empty name, or named "button", "image" or by a file: barrier (4.1.2).
- "Read more" five times: each must be clear from its own words or its sentence (2.4.4).
- A field without a name, or only a grey hint inside that goes away while typing: barrier (3.3.2).
- The written word is part of the spoken name (2.5.3), or people who control by voice cannot press it.

A control you see in the picture but not in the list has no role at all. Say "not in the list" and look at the code before you count it: the list can be cut short.

## 4. Contrast

Take the two colours from the code. From a picture a value is only an estimate. For each colour, a channel of 0 to 255 counts like this: over 10, `((c/255+0.055)/1.055)^2.4`; 10 or less, `c/255/12.92`. For white and #767676 give `calculate` this:

```
1.05/(0.2126*((118/255+0.055)/1.055)^2.4+0.7152*((118/255+0.055)/1.055)^2.4+0.0722*((118/255+0.055)/1.055)^2.4+0.05)
```

It gives 4.54. In general: (lighter + 0.05) / (darker + 0.05), each from 0.2126 red + 0.7152 green + 0.0722 blue; white is 1, black is 0.

| What | At least |
|---|---|
| Normal text (1.4.3) | 4.5 to 1 |
| Large text: from 24 px, or from 18.7 px in bold | 3 to 1 |
| Edges of fields, icons with a meaning, the mark of the cursor (1.4.11) | 3 to 1 |

4.49 is a failure; do not round up. Text over a photo: the brightest and the darkest spot behind it. Also look at hover, chosen and error colours. Things switched off and logos do not count.

Colour alone never carries a meaning (1.4.1): red and green need a word, a sign or a shape, and links inside a text need more than a colour.

## 5. Large and small

- `screen_do` with `ctrl+plus` up to 200%: nothing is cut off, everything still works (1.4.4). Then 400% in a window about 1280 wide: one column, no sideways scrolling, except for maps and large tables (1.4.10). Back with `ctrl+0`.
- Targets at least 24 by 24 px, or enough space around them (2.5.8). For fingers 44 by 44 is the better aim.
- In the code: `user-scalable=no` or `maximum-scale=1` stops people from zooming. Take it out.

## 6. In the code

- `<html lang="...">` is there and right; for Hindi `hi`, and parts in another language have their own (3.1.1, 3.1.2).
- One clear page title. Headings go down in steps and are not chosen for their size.
- Pictures: `alt` says what the picture is **for**; decoration has `alt=""`. A picture of text is replaced by text.
- Forms: every field has a `label`; an error stands in words next to the field, says how to repair it, and what was typed stays (3.3.1, 3.3.3). `autocomplete` for name, mail and address (1.3.5).
- News that appears without loading ("Added") sits in an element with `role="status"` (4.1.3).
- Motion: `prefers-reduced-motion` is respected. What moves longer than 5 seconds by itself can be stopped (2.2.2). Nothing flashes more than 3 times a second (2.3.1). A video with speech has captions (1.2.2).
- Dragging has another way with single presses (2.5.7).

## 7. Tell him

Sort by whom it stops, not by rule number:

- **Stops people:** somebody cannot finish the task at all.
- **Makes it hard:** possible, but with effort or mistakes.
- **Small.**

Spoken: can the task be done with the keyboard alone, how many places stop somebody, and the worst in one sentence. Then `show_card`: what, where, who is stopped, rule, the exact repair (old and new code or value). One cause in many places is one line.

Always add **Not tested**: a real screen reader, a real phone, other pages, everything behind the sign-in. Name the best next step: Windows has the screen reader Narrator (`ctrl+win+enter` starts and stops it), so he can do the task once with his eyes closed. A person who uses one every day finds more than you.

He asks about the law: rules differ by country and change. Look them up with `web_search`, give source and date, and say that this is not legal advice.

## 8. Repair

Offer the first group once, then `change_project` with the exact list and "keep the look". Prefer real HTML elements over added `aria-` attributes: a wrong one is worse than none. A colour that fails: keep its tone and make it darker or lighter until the number is right, and show him old and new. Then test the same places again, and say which ones you tried again and which you only changed. Keep the list with `save_note` if he wants to go on later.
