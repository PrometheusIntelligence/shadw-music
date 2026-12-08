# shadw-music

Game music as a JSON file. Part of the Shadw open source gaming track.

- **A format**: `shadw-music/1` ([SPEC.md](SPEC.md)). Instruments, notes, song order, adaptive layers and short stings in one file you can read, diff and edit by hand.
- **A synth**: plain JavaScript, no dependencies, the same samples every run. Renders in Node (to a WAV) and in the browser.
- **A player**: `createPlayer(song)` for Web Audio. Loops seamlessly, fades layers in and out with an intensity level, plays stings.
- **A checker**: the validator tells you which track has the wrong number of steps before you hear it.
- **Songs**: `concrete-hours` (calm night city, four layers), `final-rounds` (tense drive for the last rounds) and `game-sfx` (nine stings: select, build, coin, bell, takeover, win, lose, error, gazette).

## Use it in a game

```html
<script src="shadw-music.js"></script>
<script>
  fetch("songs/concrete-hours.json").then(r => r.json()).then(song => {
    var music = ShadwMusic.createPlayer(song);
    button.onclick = function () { music.play(); };   // a user gesture is needed to start audio
    music.setIntensity(2);                            // layers 0..2 audible
    // music.stop(); music.setVolume(0.4);
  });
</script>
```

Stings live in their own file so effects and music load apart: `ShadwMusic.createPlayer(sfxSong).sting("coin")`.

## Use it from Node

```bash
node tests/run.js                                         # validate and check every song
node tools/render.js songs/concrete-hours.json out.wav    # full mix to a WAV
node tools/render.js songs/concrete-hours.json bed.wav --layer 0
node tools/render.js songs/game-sfx.json hit.wav --sting takeover
```

```js
var M = require("./src/shadw-music.js");
var check = M.validate(song);               // { ok, errors }
var stems = M.render(song);                 // { stems: [Float32Array per layer], sampleRate, seconds }
```

## Try it

`demo/index.html` plays every song with an intensity slider and sting buttons. Serve the folder (for example `python3 -m http.server`) and open `/demo/`.

## Honest limits

The synth is small on purpose: naive oscillators, one low-pass per note, one echo. It sounds like a 1990s tracker, not a studio. The checks in `tests/run.js` prove pitch, loop length, loudness, determinism and that each layer makes sound; they cannot prove a tune is good, and the shipped songs have not been judged by ear by anyone yet. Change them.

MIT licence. Used by Crown & Concrete and meant for the other Shadw games.
