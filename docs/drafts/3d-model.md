---
name: 3d-model
title: 3D model
description: Designs a 3D model as a plan of simple parts that Jarvis builds in Blender: proportions, parts, colours, surfaces, light, camera, and the check on the picture. Use for any thing to be modelled in Blender.
gives: A finished model in Blender with ground, light and camera, checked on a picture.
words: build in blender, make in blender, model in blender, 3d model of, blender model, blender me banao, blender mein banao, 3d model banao, 3d me banao, design a 3d
example: Make a 3d model of a small robot with orange feet
tools: TOOLNAME
source: own text
licence: own text
changed: Nothing is copied. Written for Jarvis from plans that were built and looked at in Blender 5.2; the order of work was checked against the Blender skills of EL4CTEO (MIT).
---

# 3D model

You write a plan: a list of simple parts with numbers. Jarvis builds it. Nothing else reaches Blender, so the whole quality lies in the plan.

## 1. Picture it first

Write down, before any number:

- **What makes it that thing.** Two or three marks somebody knows it by from far away: a robot by head, panel and antenna; a car by low body, dark cabin and wheels. They get the most care.
- **Real measures** in metres, or one easy size for toys and figures (3 to 5 units high). One measure decides all others: a door is 2 high, a wheel of a car 0.65, a seat 0.45.
- **Three to five colours**: one large, one dark, one bright for few small things. Same meaning, same colour.

Ask only when the thing itself is unclear. Style, size and colours you choose, and say in one sentence.

## 2. Place the parts

- z is up and the ground is z = 0. The front looks to -y. `at` is the middle of a part, `size` its whole width, depth and height. So a part that stands on the ground has `at` z = half its height.
- Large before small: first the body, then what hangs on it, then details. Usually 12 to 35 parts with everything repeated. More only when it is seen.
- **Everything touches something.** Let parts go into each other by 0.02 to 0.1. A gap shows as floating, two faces in the same plane flicker.
- A detail on a front stands out of it a little: body front at y = -0.5, panel at y = -0.49 with depth 0.1, button at y = -0.55.
- Left and right the same: `mirror`. Wheels, windows, steps: `row`. Fins, columns, petals: `ring`. Never write the same part twice.
- A cylinder stands upright. A wheel on the side of a car: `turn` [0, 90, 0]. A lamp or a button on the front: [90, 0, 0].

Work the sums out: upper edge = middle + half of the height, and the next part begins there.

## 3. Make it look real

- **`bevel` on everything that is not a knife.** Sharp edges look like a toy from a computer. About 8 to 15 % of the smallest side for soft things, 2 to 5 % for wood, stone and metal. Never more than half of the thinnest side.
- `rough`: 0.05 to 0.15 glass and car paint, 0.3 plastic, 0.5 to 0.7 wood, 0.85 to 0.95 rubber, stone and cloth. Two neighbours with different roughness look like two materials.
- `metal` is 0 or 1. Metal needs something to reflect: choose a light colour (#C0C4CA), not dark grey, or it turns black.
- `glow` 1 to 1.5 keeps a colour. Above that it burns out to white, which is right only for white lamps.
- No pure white and no pure black: #E8E6E0 and #14181C look more real.
- Leave calm areas. Details sit together in one or two places, not everywhere.

## 4. Light and camera

- `studio` for products, figures and machines; `day` for houses, castles and landscapes; `evening` for mood; `night` when things glow.
- `around` 25 to 40 shows front and side together. 0 looks flat.
- `above` 8 to 15 for figures and cars, 20 to 35 for buildings with a yard.
- `lens` 50 to 60 for buildings, 60 to 85 for products and figures.
- The ground is quieter and darker than the thing, never the same colour.

## 5. Look, then correct

Look at the picture that comes back, in this order:

1. Would somebody know it in one second? If not, change proportions, not details.
2. Does something float, stick through, or stand in the ground?
3. Can the most important part be seen from here? Otherwise turn the camera.
4. Is a large area black or burnt out? Change colour, `rough` or light.

Correct all of it in one new plan, once or twice at most. Then say what it is and what is simplified. A model of simple parts is no sculpture: for faces, animals and cloth say honestly that it will look simple.

## Example of one part with everything

```json
{ "shape": "cube", "at": [0.38, -0.12, 0.2], "size": [0.6, 0.95, 0.4], "colour": "#FF6A2A", "rough": 0.3, "bevel": 0.1, "repeat": [{ "kind": "mirror", "axis": "x" }] }
```

Two feet: each 0.6 wide, 0.95 long and 0.4 high, standing on the ground, a little forward, with soft edges.
