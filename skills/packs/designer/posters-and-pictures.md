---
name: posters-and-pictures
title: Posters and pictures
description: Design a poster, flyer, banner, video thumbnail or a picture for a post or story, with its text, in the right size, ready to save as PNG or print as PDF. Drawn shapes, type and the owner's own photos, no picture generator.
gives: A page that shows the finished picture, with one button to save it as PNG in the exact size and one to print it or keep it as PDF.
words: make poster, design poster, create poster, poster for, make flyer, design flyer, flyer for, make banner, design banner, banner for my, make thumbnail, design thumbnail, youtube thumbnail for, thumbnail for my, make instagram post, design instagram post, instagram post for, make instagram story, instagram story for, make social media post, social media picture, picture for social media, picture for my post, image for my post, whatsapp status picture, make quote picture, design invitation, make invitation card, poster banao, poster bana do, flyer banao, banner banao, thumbnail banao, insta post banao, invitation card banao, invitation banao
example: Make a poster for my open studio day on Saturday
agents: build
tools: use_skill, build_project, change_project, open_project, project_status, screen_look, read_file, find_files, web_search, show_card
source: Anthropic skills | skills/canvas-design/SKILL.md, skills/frontend-design/SKILL.md, skills/theme-factory/SKILL.md
licence: Apache-2.0
changed: The method (first a direction in words, then the picture, little text, a second pass that only refines) is kept and rewritten. New are the questions, the sizes, the limits for text and the way to save a picture from a page of the workshop. The font files, colour themes, scripts and praise words of the source are left out.
---

# Posters and pictures

One picture, one message, read in two seconds. You draw with shapes, type and his own photos. Jarvis has no picture generator: if he wants a painted scene or a face that does not exist, say so and offer a drawn idea instead.

## 1. Facts first

You need: what it is about, what people should do, and where the picture will be seen. For an event also day, date, time and place. Ask for what is missing, one question at a time. Never fill in a date, price, address or name yourself: leave it in [square brackets] and tell him.

Say the weekday and the date together and check that they fit.

## 2. Size

| For | Pixels | Smallest text |
|---|---|---|
| Post, upright | 1080 x 1350 | 36 px |
| Post, square | 1080 x 1080 | 36 px |
| Story or status | 1080 x 1920 | 40 px; keep the top and bottom 250 px free of text |
| Video thumbnail | 1280 x 720 | 72 px, at most 5 words, nothing important at the lower right (the length stands there) |
| Link preview | 1200 x 630 | 48 px |
| A4 for print | viewBox 2100 x 2970, page 210 x 297 mm | 11 point, which is 39 units there |
| A3 for print | viewBox 2970 x 4200, page 297 x 420 mm | 14 point, which is 49 units there |

The services change their sizes and where they cut. For anything that matters, look up the size with `web_search` and name the date of the source. Several places: finish one size first, then arrange the same idea anew for the others. Never stretch.

A print shop may want 3 mm more on every side and its own file rules: he asks the shop.

## 3. A direction, before any drawing

Write these six lines and tell him the first one:

- **Idea:** one image that belongs to this subject only. For a pottery day: a bowl seen from above, its rings are the hours of the day. Not "modern and clean".
- **One large thing:** a shape, a photo or a word that fills at least half of the picture.
- **Type:** one family with character for the large words, one quiet one for the facts. On Windows these are there: Georgia, Constantia, Cambria, Sitka, Bahnschrift, Impact, Franklin Gothic Medium, Candara, Trebuchet MS, Segoe UI. Hindi and other Indian scripts: Nirmala UI, with more room between the lines for the signs above and below. Always name a second choice.
- **Colours:** 3 to 5 as exact values, taken from the subject. One covers most, one is kept for the thing people should do.
- **Order:** what is read first, second, third.
- **Quiet:** where nothing happens. At least a quarter of the picture.

Test it: would the same six lines come out for any other event? Then change the idea. Avoid what always comes first: purple gradients, floating circles, sparkles, small pictures from everywhere, a white box over a photo.

Give two directions to choose from only when he is unsure or it is for his company. Otherwise choose and go on.

## 4. Text

- At most 7 words large, about 25 words in all. The rest goes on the page behind the link.
- The largest text is at least 3 times the smallest. Three sizes are enough.
- The action is exact: "Come on Saturday, 11 am, Mill Lane 4", not "Learn more".
- Contrast at least 4.5 to 1. On a photo: a calm spot, or a darker area as part of the design.
- Edge at least 7% of the width. Nothing touches it by accident; what is cut off is cut off clearly.
- Large words need less space between lines (0.9 to 1.05) and are broken by sense, not by chance.
- Everything is spelled right: read each word once backwards, and each number with him.

## 5. Build it

`build_project` with a full request: his words, the facts, the six lines, the exact texts with their line breaks, the size, and these rules for the page, which are tested and needed:

- The picture is **one inline SVG** with a viewBox in the exact size and `xmlns="http://www.w3.org/2000/svg"`. All colours and fonts stand as attributes inside the SVG, because a style of the page does not come along when it is saved. Only installed fonts.
- Button "Save as PNG": the SVG becomes text (XMLSerializer), then a Blob of the type `image/svg+xml`, an Image, a canvas in the exact size, `toBlob`, and a link with `download`. Afterwards a line such as "Saved 1080 x 1350" appears.
- His photo: a field "Choose photo" that reads the file with FileReader as a data address into an `<image>` of the SVG. **Never draw a picture from the project folder on the canvas:** the browser then refuses to save. Until he has chosen one, the place shows a drawn shape that looks finished.
- For print: `@page` with the size in mm and margin 0, the SVG in the full size of the sheet, everything else hidden in print, and a button "Print or save as PDF".
- The buttons and fields stand beside the picture, never on it. On a phone the picture fits the width.
- A check that presses the save button and sees the line with the size.

Several pictures of a series: the same page with one SVG for each, the same edges, type and colours; one thing changes from picture to picture.

## 6. Second look: only refine

When it is ready, `open_project` and `screen_look` with a picture. Then:

1. Small test: make it about as wide as a thumb with the keys `ctrl+minus` (he can do it, or the screen). Are the large words still readable?
2. Overlaps, cut letters, words that stick to the edge, a wrong font.
3. Facts against his words, letter by letter.
4. Take one thing away. If nobody misses it, it stays away.

Do not add anything in this round. Repair with `change_project` and exact values: "headline 150 to 176, 40 further down".

## 7. Tell him

- What the idea is, in one sentence, and how to save it: "Choose your photo, then press Save as PNG."
- Every place in brackets that he must fill in.
- What you did not test: the colours on paper, the cut of the service, his real photo.
- He posts it himself. You do not post anything as part of this.

Leave out: logos, characters and photos that belong to others, the style of a named living artist, made-up reviews, seals or partner names, and real people in things they did not say. Text for the post itself: at most three lines, offered once.

He wants a whole page and not one picture: use the skill `design-craft`.
