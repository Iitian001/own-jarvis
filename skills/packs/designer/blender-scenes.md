---
name: blender-scenes
title: 3D scenes in Blender
description: Build a detailed 3D scene, model or animation in Blender that looks good and not like toy blocks. Planning, real measures, forms, surfaces, light, camera flight, and the check on the pictures.
gives: A finished scene in Blender with forms, surfaces, light and camera, looked at and improved at least once, saved as a .blend file.
words: build .. in blender, make .. in blender, create .. in blender, model .. in blender, animate .. in blender, scene in blender, blender scene, blender model, blender animation, 3d scene, 3d model of, make a 3d, build a 3d, design a 3d, create a 3d, 3d animation, blender me banao, blender mein banao, blender me .. banao, blender mein .. banao, 3d model banao, 3d me banao
example: Build a small mountain railway station in winter in Blender
tools: use_skill, build_in_blender, find_files, web_search
source: own text
licence: own text
changed: Nothing is copied. Written for Jarvis after scenes that were built and looked at in Blender 5.2.
---

# 3D scenes in Blender

The work is done with `build_in_blender`. Work in rounds. One round is never enough for a scene with much in it.

## 1. Plan before the first line

- **One idea.** What should somebody feel or notice first? Everything else is quieter than that.
- **Three depths:** something near the camera, the main thing in the middle, something far away. A scene without a near and a far part looks like a model on a table.
- **Real measures in metres.** A person 1.7, a door 2.1, a storey 2.8, a table 0.75. Decide them first; all other sizes follow.
- **A plan of the ground:** where are ways, water, squares, heights? Real places are not a grid: ways bend, the ground rises, things stand a little turned. Straight rows and mirrored halves look made by a machine.
- **Five to seven colours** with one that leads and one bright one that is rare.

## 2. Round one: the big forms

- Write small makers (`def house(...)`) with real choices inside: width, height, form of the roof, side building, balcony, age. Ten things from one maker must be ten different things, not ten sizes.
- The outline against the sky counts most. Vary heights; let one thing be clearly the highest.
- Everything stands on something and touches it. Nothing floats, nothing sticks through a wall, no two faces lie in the same plane.
- Ground and water are never one flat plane: heights, edges, steps, a bank.
- Equal small parts share one mesh (`bpy.data.objects.new(name, same_mesh)`), so thousands of them cost little. Put parts that never move apart into one mesh with bmesh. Stay under about 2,500 objects and 1.5 million points.
- Give collections and objects names a person understands.

Ask for pictures from the start, the middle and the end of the flight.

## 3. Round two: what makes it real

- **Bevel** every visible edge: a Bevel modifier, 1 to 3 cm for wood and stone, 2 segments. Sharp edges are the first thing that looks false.
- **Surfaces, not plain colours.** In the shader: Noise or Voronoi into the colour through a Color Ramp (small differences), the same into Roughness, and a Bump of small strength. Wood with stretched noise, stone and plaster with rough noise, water dark, roughness 0.05 to 0.15 with two sizes of waves as bump. Every material gets it, or the plain ones stand out.
- **A little disorder:** each copy turned by 1 to 4 degrees, sized by 3 to 8 percent, colours a little apart; a plank missing, a rope hanging, a shutter half open.
- **Small things in groups** where people work: crates, barrels, nets, ropes, sacks, plants, signs, tools. Empty places between them.
- **Signs of life:** smoke, birds, washing on a line, simple figures of people. Figures stay small and simple.
- Glass and lamps glow with the colour of fire (about 1.0, 0.55, 0.2), strength 3 to 8. More burns out to white.
- Many lamps: the glowing glass does the look. Give only about eight real lights a shadow (`light.use_shadow = False` for the rest), or the graphics card runs out of room for shadows and everything gets slow.

## 4. Light

- One light leads and has a direction. The others are weaker and of another colour: warm lamps against a blue evening, cool shade against a warm sun.
- The sky is a run of colours, never one grey. For evenings: warm at the horizon, dark blue above, a few clouds or stars.
- A thin haze lets the far part fade: a big box with a Volume Scatter of very small density (about 0.002 to 0.01), or colour mixed in by distance.
- Shadows under things show that they stand there. Choose the view transform AgX and set the exposure so that neither black nor white swallows large parts.

## 5. Camera and movement

- Eye height of a person (1.6) or clearly higher, seldom in between. Lens 24 to 35 for places, 50 to 85 for things.
- A flight is one calm move with a reason: it begins at something near, passes something, ends at the best view. Bezier keys with soft beginning and end, or a camera on a curve with a target it looks at. Never through a wall; test it with pictures at five points.
- 10 to 20 seconds at 24 frames. Something else moves too: water, flags, ships rolling, lamps flickering, smoke.

## 6. Look, and be hard

Look at every picture and answer, one by one:

1. Is it known in one second, and does the eye go to the main thing?
2. Which three things look the most like a toy? Repair exactly these in the next round.
3. Does anything float, stick through, repeat visibly, or stand in a straight row?
4. Are there large plain surfaces, a flat horizon, a black or a white hole?
5. Is something the owner asked for missing or hard to see?

Do at least two rounds after the first. Stop when the answers are good, not when the list is done. At the end say in two sentences what is there and what stayed simple.
