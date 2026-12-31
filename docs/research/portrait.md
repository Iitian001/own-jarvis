# Does a model for faces make a painted portrait better?

31 Dec 2026, one studio portrait, sheet 896 x 1195, 4 cores, no graphics card. Difference to the photo in steps of a colour (root mean square, 0 to 255, less is better), worked out without Paint. "Lips": how red they are; the photo has 53.3.

| Model that finds the parts | Numbers in it | One look | Whole | Eyes | Mouth | Hair | Lips |
|---|---|---|---|---|---|---|---|
| none | 0 | | 6.9 | 9.7 | 8.1 | 5.8 | 44.3 |
| **BiSeNet** | 13.3 million | 0.7 s | 6.8 | 9.9 | 7.5 | 4.6 | 49.4 |
| SegFormer B3 (no lips) | 47.2 million | 1.1 s | 6.8 | 10.0 | 8.1 | 4.9 | 44.0 |
| SegFormer B5 | 84.6 million | 1.4 s | 6.8 | 10.0 | 7.5 | 4.6 | 48.1 |
| FaRL | 161.6 million | 1.7 s | 6.8 | 10.1 | 7.5 | 4.5 | 48.5 |

- A larger model does not paint better: all of them find the mouth, and more is not needed. We found none for faces near 100 million.
- The gain is small and lies in the lips and the hair. The painting does not get faster.
- One painter for each part (hair, skin, eyes, mouth) instead of squares was tried too: not nearer to the photo (7.5 to 7.7), and the colour changed twice as often, which costs time in Paint.
- One photo is one photo. Darker or lighter skin, beards, scarves, several people and profiles were not tried.
- The weights are under MIT, but they were trained with CelebAMask-HQ, which is for non-commercial research.
