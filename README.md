# Botanical Garden

A generative musical instrument for iPad that makes small postcards, 60 to 90 seconds long: minimal glitches, micro-loops and ambient botanica. Every sound is synthesised in the browser. There are no samples in the project.

## The idea

The stream is time. A small ensemble (piano, string, kalimba, flute) and synthetic nature play at the source on the left. The sound flows downstream to the right and is gone after eight seconds. The swell in the water is the actual sound level, and every leaf is a note.

The plants have their roots in the water. They drink a short cutting from the stream where they stand and play it in their own way.

| Plant | What it does with the cutting |
| --- | --- |
| Vine | micro-loop |
| Bamboo | stutter, one joint for every repeat |
| Dandelion | scatters grains |
| Water lily | freezes and holds the sound |
| Fern | plays it backwards, or stops and starts like a tape |
| Moss | clicks a few milliseconds long |
| Orchid | spectral: the strongest partials open one by one |

## Play

- **Tap** in the garden to plant. Where you tap sideways decides how old the sound is that the root drinks. The upper bank sounds bright, the lower bank dark.
- **Drag** a plant and it drinks new sound. **Tap** it to adjust it.
- **Hold** a finger in the water and move it to play the stream directly.
- **Self-seeding** lets the garden plant and dig up by itself. Whatever you touch is left alone.
- **New seed** gives a new key, tempo, ensemble and climate. The same number always gives the same starting point.

## Record

1. Choose 1:00, 1:15, 1:30 or Free.
2. Choose Audio, + garden (films the garden) or + camera.
3. Tap Record. With a set length, the recording fades out and stops by itself.

Recordings end up in the Herbarium: six tracks you can move, trim, fade, reverse and layer. Save a single track or the whole mix as WAV (24-bit, stereo).

## Run it

Put the folder on any web server with https. With GitHub Pages: Settings, Pages, Deploy from a branch, `main`, `/ (root)`. Open the page in Safari on iPad and choose Share, Add to Home Screen. It then opens in full screen and works offline.

Locally: `python3 -m http.server`, then open `http://localhost:8000`.

## The code

No build step and no dependencies.

- `js/engine.js`: all DSP. Runs as an AudioWorklet, and in Node.
- `js/garden.js`: the garden in ASCII.
- `js/recorder.js`: WAV, video, tracks and storage.
- `js/app.js`: the interface.
- `tools/render.js`: test-renders a postcard without a browser, for example `node tools/render.js 338 75 postcard.wav mist=0.6`.

The typefaces Departure Mono and Spline Sans Mono are included under the SIL Open Font License, see `fonts/`.
