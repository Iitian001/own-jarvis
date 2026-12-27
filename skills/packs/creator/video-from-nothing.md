---
name: video-from-nothing
title: Video from nothing
description: Makes a new video without a recording: an intro with a name, animated titles, a slideshow of pictures with music, simple motion graphics. Use when there is nothing filmed, or an opening is wanted.
gives: A finished video in Videos/Jarvis, made of drawn scenes or the owner's pictures, with music.
words: make an intro, make me an intro, intro with my name, intro for my, second intro, intro video, animated title, animated logo, motion graphics, video from these pictures, video from my pictures, video from my photos, slideshow, slide show of, intro banao, intro bana do, photos ka video, photo se video banao, create a video about, make a video about
example: Make a 15 second intro with my name and music
tools: find_files, look_at_video, make_video
source: own text
licence: own text
changed: Nothing is copied. Written for Jarvis from general practice in motion design and from trying the scenes of its video tool.
---

# Video from nothing

## 1. Settle three things

What it is for (shape and length follow from that), the exact words, and one accent colour. Take what the owner already said. Ask only for words you cannot know, such as a name; never invent one, nor a date or a number.

| For | `shape` | Length |
|---|---|---|
| Opening of a longer video | `wide` | 3 to 8 s |
| Reel, story | `tall` | opening at most 2 s, all of it 15 to 30 s |
| Pictures with music | as most of the pictures | 2.5 to 4 s for each |

## 2. Ready scenes first

`make_video` draws these itself, and they look right in every shape: `intro`, `title`, `list`, `number`, `end`. Most wishes are three to five of them. One thought for each scene, up to six words, long enough to read it twice. The same accent colour in all.

Pictures: find them with `find_files`, look at each with `look_at_video` and `"sort": "picture"`. Then a slow `move`, in turn `in`, `left`, `out`; `"fit": "whole"` when a head or an edge would be cut off; `fade` of about 0.4 between them. The best picture first, the second best last.

## 3. A drawing of your own

Only when no scene can show it: a logo that draws itself, a diagram that grows, a path on a map. Use a clip of the type `drawing` with a canvas and a function that draws the picture for a given second:

```js
const c = document.querySelector('canvas'), g = c.getContext('2d'); c.width = W; c.height = H;
const ease = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
function frame(t, seconds) { g.clearRect(0, 0, W, H); /* everything from t alone */ }
```

- Everything follows from `t`. Nothing is added up from picture to picture.
- Sizes as parts of `W` and `H`, never fixed pixels. Nothing important in the outer tenth; in `tall` the top 12% and the lowest 22% stay free of words.
- One movement at a time: things come in within 0.3 to 0.8 s, slow down at the end, then rest at least a second.
- No internet: no libraries, fonts or pictures by address. Pictures of the owner go into `pictures`.

## 4. Sound

`calm` for names, pictures and quiet things, `beat` with `"onBeat": true` for a reel. A `whoosh` when the first thing flies in, a `ding` or `boom` on the most important moment. More only disturbs. If the owner wants a certain song, they have to give the file; nothing is fetched.

## 5. Check

A `draft` first. On the sheet: is every word whole and large enough, is a picture empty that should not be, does the end rest? Correct at most twice, then make it for real.

Tell the owner the name, the length and what stands in it. Say that you saw single pictures and did not hear the sound.
