# shadw-music/1

A song is one JSON file. Everything a game needs is in it: the instruments, the notes, the order, the loop layers and the short stings. The same file renders to the same samples every time, in Node or in a browser.

```json
{
  "format": "shadw-music/1",
  "title": "Concrete Hours",
  "bpm": 88, "stepsPerBar": 16, "swing": 0.08,
  "instruments": { "pad": { "wave": "saw", "gain": 0.22, "adsr": [0.35, 0.3, 0.7, 0.7], "lp": 900, "voices": 2, "detune": 9 },
                   "kick": { "drum": "kick" } },
  "tracks":   [ { "id": "pad", "instrument": "pad", "layer": 0 }, { "id": "kick", "instrument": "kick", "layer": 2 } ],
  "patterns": { "a": { "bars": 1, "tracks": { "pad": "A3+C4+E4:16", "kick": "x:1 -:5 x:1 -:1 x:1 -:7" } } },
  "song":     [ "a", "a" ],
  "echo":     { "beats": 0.75, "feedback": 0.3, "mix": 0.2 }
}
```

## Top level

| field | meaning |
|---|---|
| `format` | always `"shadw-music/1"` |
| `title` | a name |
| `bpm` | 30 to 300, beats per minute |
| `stepsPerBar` | grid steps in a bar, default 16 (sixteenth notes in 4/4) |
| `swing` | 0 to 0.5; delays every odd step by this fraction of a step |
| `level` | loudest sample of the full mix, 0 to 1, default 0.85 |
| `instruments` | name to instrument (below) |
| `tracks` | list of `{ id, instrument, layer?, gain? }`. `layer` is 0 to 7 and drives adaptive music |
| `patterns` | name to `{ bars, tracks }` |
| `song` | the order of patterns. It loops. May be empty when the file only holds `stings` |
| `stings` | name to `{ bars, tracks, bpm?, level? }`: one-shot sounds that play once and ring out |
| `echo` | optional feedback delay on the loop: `{ beats, feedback (0 to 0.95), mix (0 to 1) }` |

## Instruments

Pitched: `wave` is `sine`, `triangle`, `square`, `saw` or `noise`. Optional: `gain`, `adsr` as `[attack, decay, sustain level, release]` (seconds, level 0 to 1), `lp` (low-pass in Hz), `voices` 1 to 4 with `detune` in cents spread, `vibrato` (percent).
Drum: `drum` is `kick`, `snare`, `hat`, `openhat` or `clap`. Any `x` in a track plays the drum.

## Track notation

A track in a pattern is one string of space-separated tokens. `|` is ignored and only helps reading.

| token | meaning |
|---|---|
| `C4` `F#3` `Bb2` | a note, one step long. Octave number follows (C4 is middle C, A4 is 440 Hz) |
| `C4:4` | the note held four steps |
| `C4+E4+G4:8` | a chord of three notes, eight steps |
| `C4:2@0.6` | velocity 0 to 1 after `@` |
| `-` `-:4` | a rest of one or four steps |
| `x` `x:2` | a drum hit (on a drum instrument) |

The steps in a track must add up to exactly `bars * stepsPerBar`. The validator rejects anything else, so a wrong count is found when you write it, not when you hear it.

## Layers (adaptive music)

Tracks with the same `layer` are mixed into one stem. A player starts all stems together and fades them by an intensity level: level 0 is layer 0 only, level 2 is layers 0 to 2. A game raises the level when the stakes rise (the last rounds, a takeover) and lowers it when they fall.

## Rendering

The reference synth (`src/shadw-music.js`) is plain JavaScript with no audio library. `render(song)` gives one `Float32Array` per layer at 32000 Hz by default. The loop is seamless: note tails wrap around the end. A seeded noise source makes drums identical on every run. `renderSting(song, name)` renders one sting with its tail. `toWav(samples, rate)` writes a 16-bit mono WAV.

A different engine can read the same files; only the notation and fields above are the format. Sound will differ.

## Versions

`shadw-music/1` is fixed. New optional fields may appear without changing the number; a reader ignores fields it does not know. A change that alters the meaning of an existing field becomes `shadw-music/2`.
