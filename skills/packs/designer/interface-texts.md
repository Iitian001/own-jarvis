---
name: interface-texts
title: Interface texts
description: Write or repair the small texts in an app, page or form: buttons, labels, errors, empty screens, questions before deleting, messages and mails that a program sends. For existing screens or a list of texts, not for articles or adverts.
gives: A table with old text, new text and reason, one list of fixed names, and the change in the project if wanted.
words: interface text, ui text, ux writing, ux writer, microcopy, button text, text on button, name for button, label for button, texts in my app, texts of my app, texts on my page, text in my form, wording in my app, wording of my app, improve wording, rewrite error message, write error message, better error message, error messages in my app, empty state text, empty screen text, confirmation text, text for popup, button par kya likhu, button ka text, error message likho, app ke text, what should the button say
example: Rewrite the button text and the error messages in my booking app
agents: change
tools: use_skill, project_status, list_folder, read_file, open_project, look_at_project, change_project, screen_look, show_card, save_note
source: Anthropic skills | skills/frontend-design/SKILL.md
source: gstack | plan-design-review/SKILL.md
licence: Apache-2.0, MIT
changed: The rules of the source's part on writing in design are kept in new words and worked out: steps, a pattern for each kind of text, lengths, Hindi and Hinglish, and the report are new and written for Jarvis's tools.
---

# Interface texts

People do not read a screen, they look for the next step. Each text has one job. If taking it away changes nothing, take it away.

How a brand sounds, and warmth at large moments, belongs to `design-craft`, part `emotion`. Here it is about being understood at once.

## 1. Collect

- A project: `project_status` for the folder, `list_folder` and `read_file`; for a large folder of his `look_at_project` first. Look at the screens with `open_project` and `screen_look`: a text can only be judged where it stands.
- One sentence from him: work on that sentence, and give it back at once. The rest of this guide is then too much.
- Note for each text: where, for whom, what happened just before, what can the person do next.

What the program really does decides the text. Read the code behind it. If you do not know whether "Delete" can be undone, ask or mark it; never promise it.

## 2. One name for one thing

Make the list first, because it repairs the most:

| Thing | Name we use | Not any more |
|---|---|---|
| what a customer books | booking | order, reservation, request |
| to take it back | cancel booking | delete, remove, withdraw |

- The name is the word **his customers** say, not the word in the code: "messages from the website", not "webhook".
- An action keeps its name all the way: button "Publish", question "Publish this page?", message "Published".
- Two different things never share a name. "Cancel" closes a window; then "Cancel booking" must say the whole thing.

## 3. Patterns

**Button:** verb and thing, 1 to 3 words. "Save changes", "Send invoice". Not "Submit", "OK", "Yes", "Click here". Two buttons side by side must be clear without the text above.

**Label of a field:** one or two words, always visible, above the field. A hint only when people get it wrong: "As on your bank card". An example is not a label.

**Error:** what is wrong, then what to do, then what was kept. No blame, no code number first, no "Oops", no "something went wrong" when the program knows more.

| Before | After |
|---|---|
| Invalid input | This phone number has 9 digits. It needs 10. |
| Error 500 | We could not save your booking. Your entries are still here. Try again in a minute. |
| You entered a wrong password | That password does not match. Try again or set a new one. |

When a sign-in fails, do not reveal whether the address exists: "Address or password does not match." When the program does not know the cause, say that and offer a way on.

**Empty screen:** what will be here, and the first step. "No bookings yet. New ones appear here. Share your booking page." Three cases that need three texts: nothing yet, nothing found ("No results for 'kaju'. Clear the filter."), could not load ("Try again").

**Question before something that cannot be undone:** the question names the thing, the text names the result, the button names the action. "Delete 12 photos? They cannot be brought back." with "Delete photos" and "Keep photos". If it can be undone, do not ask: do it and offer "Undo".

**Message after an action:** what happened, in the past, with the thing. "Invoice sent to Asha." No "successfully".

**Waiting:** what is going on, if it takes longer than a moment. "Uploading 3 of 8". Never a made-up time.

**Link:** says where it goes, also when read alone: "Prices for 2 people", not "here".

**Money, data, agreement:** the full price and what repeats, before the button. "No" is as easy and as neutral as "yes": never "No, I do not want to save money". Never hurry people with a made-up "only 2 left". Texts with a legal meaning (terms, consent, health, tax) you only mark: he has them checked.

## 4. Rules for all of them

- Everyday words, active, now. Sentences under 15 words. The important word first.
- "You" for the user. "We" only when the company does something.
- Small letters after the first word, also on buttons. No capitals for whole words. No exclamation marks, except for something truly happy, at most one per screen.
- Numbers as digits, the unit with them. Dates so that nobody can mix them up: "4 March", not "04/03".
- No jokes where something went wrong or costs money.
- No praise in place of facts: "easy", "powerful" and "smart" go out.
- Leave places for names and numbers as they are in the code (`{name}`, `%s`), and think of 0, 1 and many: "1 booking", "2 bookings".
- Text for screen readers (`aria-label`, `alt`) belongs to the list. It begins with the same words as the visible text.

**Length:** leave a third more room, because other languages are longer. Try the longest real name.

**Hindi and Hinglish:** ask once which one his customers write. Hinglish keeps the English words people really use: "Booking cancel karein", not a word from the dictionary. Choose one polite form ("karein", not once "karo" and once "kijiye"). In another language than English, let a person who speaks it read the list before it goes out, and say so.

## 5. Tell him

Spoken: what the main problem was ("the same thing had four names") and how many texts change. Then `show_card` with a table: place, old, new, reason in a few words. The ones that stop people first: errors, buttons, questions before deleting. What is good stays; do not change words to have changed something.

Name what is open: texts you could not see because they come from a server, promises you could not check in the code, everything a lawyer or a native speaker should read.

## 6. Put it in

After his yes: `change_project` with the exact pairs, old and new, and "only these texts, no code, no layout, and the same names in checks that look for them". He sees each line in a folder of his own. Then look at the longest new texts on the screen: does everything fit, also when it is narrow?

Keep the list of names with `save_note`, or as a file in the project, so that the next screen uses them too.
