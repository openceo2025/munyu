# むにゅ — promo video

A ~44 second promo for `../munyu.html`: a hand-animated opening made in
JavaScript, then real gameplay recorded from the game itself, then an end
card. Output is `out/munyu-promo.mp4` (1920×1080, 30 fps, H.264 + AAC).

```
npm install
npm run render        # everything: animation, gameplay, edit, sound
```

or one stage at a time:

| step | command | makes |
| --- | --- | --- |
| animation | `npm run anim` | `work/clips/intro.mp4`, `outro.mp4` |
| gameplay | `npm run game` | `work/clips/meadow-1.mp4` … `river-1.mp4` |
| edit + sound | `npm run assemble` | `out/munyu-promo.mp4`, `out/munyu-promo-poster.jpg` |

Needs Google Chrome (set `CHROME_PATH` if it is not in the usual place) and
a network connection for the Google Fonts the pages use. ffmpeg comes from
`ffmpeg-static`.

## How it is made

**The opening and the end card** (`src/intro.html`, `src/outro.html`,
`src/common.js`) are drawn on a canvas with the game's own palette, fonts,
jelly shading and dot eyes. Every frame is a pure function of time
(`renderAt(t)`), so they render frame-exact. Open either file directly in a
browser to watch it loop.

**No spoilers.** The mountain, the snow and the grey one at the summit are
the game's to reveal, so neither the animation nor the gameplay shows them.
`render-game.js` checks every recorded frame and prints a warning if any
mountain ground comes into view.

**The gameplay** is the real, unmodified game. `render-game.js` loads a copy
of `munyu.html` with one added line that exposes its internals, hides the
sound button, and injects two scripts:

- `capture-hooks.js` puts the page on a virtual clock — `performance.now`,
  animation frames, timers and idle callbacks only advance when the renderer
  steps them — and seeds `Math.random`. Every video frame is exactly two
  60 Hz steps of the simulation however long capture takes, and every take
  plays out the same way each time.
- `director.js` stages each take (where the player stands, how hungry it is,
  which blossoms are about) and then plays it with a virtual finger: real
  pointer events on the game's stage, so the joystick, carrying, planting and
  pulses all go through the same code a player's hand does.

Frames are taken straight from the game canvas; the one HTML element over it,
the place label, is redrawn onto the frame from its computed style.

**The sound** (`src/music.html`) is the game's own synthesiser and score —
the staff-roll arrangement — rendered offline on a seeded random source.
Sound effects are placed where the game actually played them during
capture.

**The edit** (`src/assemble.js`) joins the clips with ffmpeg `xfade`
transitions and muxes the score. Change the `EDIT` table there to reorder,
retime or swap transitions; re-run `npm run assemble` only.

To preview without a full render:

```
node src/stills.js intro 1.5 4.4 13.2            # moments of the animation
STILLS=15 node src/render-game.js plant          # every 15th frame of a take
node src/sheet.js work/sheet.png work/stills/*   # lay stills on one sheet
```
