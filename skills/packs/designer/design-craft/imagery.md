---
about: Generating or preparing images, cut-outs, sprite sheets
---

# Imagery: generating and preparing it

## Art direction first

Decide one point of view for the whole site before generating anything: light direction, palette,
lens (macro, wide, editorial), background treatment, and how people are shown. Write it once and reuse
the same phrasing in every prompt so the set looks like one shoot.

## Pipeline

**[Jarvis]** Jarvis has no picture generator of its own. The steps below need a service the owner already pays for, and a script
that he allows with `run_command`. Without that, draw with SVG, CSS or canvas, or use his own pictures. Never ask for a key in
the chat: he puts it into the file himself.

- Most image APIs are OpenAI-compatible (`{base}/v1/images/generations`, `/v1/images/edits`). Keep the base URL and
  key in a git-ignored `.env`; generate from a script in `scripts/`, never from client code; never print the key.
- Generation costs money: write the prompt list to a file, generate once, cache outputs, regenerate one asset at a time.
- Responses carry `b64_json` or a `url`. Retry transient upstream errors with backoff, up to 3 times.
- Cut-outs (characters, products, props): ask for a transparent background, or a flat green screen you key out.
- Sprite sheets: ask for evenly spaced frames on one row, then slice at the emptiest column between figures.
- Scene plates without people unless the brief needs them; generated faces read as stock.
- Ship WebP at 2× display size, lazy-loaded below the fold. Supplied images that don't fit the concept may be
  left out; say so in the handoff.

## Product cut-outs

- Ask for a transparent background, a front view, and no ground shadow; add the shadow in CSS or canvas.
- Product variants (flavours, colours) share **one prompt skeleton** with only the variant details changed,
  so logo, framing and proportions match.
- Generated "transparent" PNGs often carry a faint halo. Crop to an alpha threshold, not the raw bounding box,
  then place every variant on **one shared canvas size**, bottom-aligned, so they render at the same scale:

```python
from PIL import Image
im = Image.open(src).convert("RGBA")
mask = im.split()[3].point(lambda v: 255 if v > 60 else 0)
im = im.crop(mask.getbbox())
W, H = 490, 1240                                   # shared canvas for all variants
s = min(W / im.width, H / im.height)
im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
canvas = Image.new("RGBA", (W, H)); canvas.paste(im, ((W - im.width) // 2, H - im.height), im)
canvas.save(dst, "WEBP", quality=86, method=6)
```

- Check edges on the page's real background colour. A dark preview can hide fringes.

## Photography

- Export WebP around quality 80; hero and full-bleed images at about 1536px wide; lazy-load below the fold.
- Read every generated image before using it: check text the model printed (prices, ABV, labels) and make
  the page copy agree with it, or regenerate.
- People: specify a diverse cast (ages, ethnicities, genders, abilities) and everyday, modest clothing.
  Check against the category's advertising norms. For alcohol: adults only, no sexual appeal, no implication
  that drinking brings social or sexual success. Regenerate anything that fails.
- Label AI-generated imagery somewhere visible (the footer is fine) when it could be mistaken for real
  photography of the product or people.

## Secrets

Image API keys go in environment variables for the generating script, never in files that get committed
or published.
