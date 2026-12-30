# Botanical Garden

A generative musical instrument for iPad that makes small postcards, 60 to 90 seconds long: minimal glitches, micro-loops and ambient botanica. Every built-in sound is synthesised in the browser. There are no samples in the project, but you can record your own sound or play a file through the garden.

## The idea

The stream is time. A small ensemble of synthesised instruments and synthetic nature play at the source on the left. The sound flows downstream to the right and is gone after eight seconds. The swell in the water is the actual sound level, and every leaf is a note.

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

- **Tap** in the garden to plant. Where you tap sideways decides how old the sound is that the root drinks. Up and down decides the pitch: a plant in the stream keeps the pitch of what it drinks, and there are four equal steps above (+7, +12, +19, +24 semitones) and four below (-5, -12, -17, -24).
- **Drag** a plant and it drinks new sound. **Tap** it to adjust it.
- **Hold** a finger in the water and move it to play the stream directly.
- **Self-seeding** lets the garden plant and dig up by itself. Whatever you touch is left alone.
- **New seed** gives a new key, tempo, ensemble and climate. The same number always gives the same starting point.

## View: from river to flowers

*Bloom* moves the picture from river to flowers without touching the sound. The stream thins to a thread that swells with the sound and where a root drinks, the plants grow and open their flowers as they play, and every note leaves a flower that stays: one shape and colour for each instrument, taller for higher notes. When you record, the meadow starts empty. There is one setting for the screen and one for the overlay video. *Stream* runs low, middle or high, for instance low along a horizon. *Outline* draws a thin edge around the characters in the overlay, for busy footage.

## Video with a transparent background

Choose *+ overlay* before you record. You get the garden on its own, without background, signs or caption, as a layer to put on top of other footage. The file is a QuickTime movie in ProRes 4444 with an alpha channel (premultiplied on black) and the take's 24-bit sound, 15 pictures a second. It is made when the take is finished, so keep the garden open meanwhile. Expect about 13 MB per second. The picture covers the first two minutes of a take. Record in *Night* for light characters on dark footage.

## The order of the effects

Stream speed, echo, mist, sway, autumn, volume. With *Mist last* on the Climate page, the reverb moves to the end, after sway and autumn, so dropouts ring out instead of cutting the tail.

## Your own sounds

The Source page has three modes.

- **Instruments**: twelve built-in ones. Piano, string, kalimba, flute, a pure sine, two analog voices (saws through a 24 dB ladder filter, at 40% when *Light* is in the middle), crystal bowl, claves, tingsha, log drum and seed rattle. Tap a name to hear it alone. The box in front decides whether it plays in *Mixed*. The boxes stay as you left them when you take a new seed.
- **Sampler**: record up to six seconds with the microphone. The silence is trimmed, the pitch is found and the sound is tuned, so C on the keys is a true C. Knocks and noise without a clear pitch play as they are. Six sounds are kept in the browser. *Add to instruments* puts a sound among the instruments of the current patch, where it can play alone or join Mixed. A new seed starts from the built-in ones again.
- **File**: play an MP3 or WAV of up to eight minutes through the garden instead of the ensemble. Dry / wet goes from the untouched file, past the whole garden, to only what the plants make of it. Choose File as the recording length to process it to the end. The file never leaves your device.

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
- `js/sampler.js`: the microphone, pitch detection and your own sounds.
- `js/recorder.js`: WAV, video, tracks and storage.
- `js/overlay.js`: the garden as a video with a transparent background.
- `js/app.js`: the interface.
- `tools/render.js`: test-renders a postcard without a browser, for example `node tools/render.js 338 75 postcard.wav mist=0.6`.

The typefaces Departure Mono and Spline Sans Mono are included under the SIL Open Font License, see `fonts/`.
