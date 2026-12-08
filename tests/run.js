// node tests/run.js : checks the format, the synth and every song in songs/
var fs = require("fs"), path = require("path"), crypto = require("crypto"), M = require("../src/shadw-music.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } }
function load(f) { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "songs", f), "utf8")); }
function sha(b) { return crypto.createHash("sha256").update(Buffer.from(b.buffer)).digest("hex"); }
function peak(b) { var p = 0; for (var i = 0; i < b.length; i++) if (Math.abs(b[i]) > p) p = Math.abs(b[i]); return p; }
function rms(b) { var s = 0; for (var i = 0; i < b.length; i++) s += b[i] * b[i]; return Math.sqrt(s / b.length); }
function pitch(b, sr) { var z = 0; for (var i = 1; i < b.length; i++) if (b[i - 1] < 0 && b[i] >= 0) z++; return z / (b.length / sr); }

// notes and parsing
ok(M.midi("A4") === 69 && M.midi("C4") === 60 && M.midi("C#4") === 61 && M.midi("Bb3") === 58, "midi names");
ok(Math.abs(M.hz(69) - 440) < 1e-9 && Math.abs(M.hz(57) - 220) < 1e-9, "hz");
var errs = [], p = M.parseTrack("C4:2 - E4+G4:3@0.5 x", "t", errs);
ok(!errs.length && p.steps === 7 && p.events.length === 3 && p.events[1].notes.length === 2 && p.events[1].vel === .5 && p.events[2].drum, "parseTrack");
errs = []; M.parseTrack("H4 C4:0 c4", "t", errs); ok(errs.length === 3, "bad tokens are reported");

// validation catches mistakes
var base = { format: "shadw-music/1", title: "t", bpm: 100, instruments: { s: { wave: "sine" } }, tracks: [{ id: "a", instrument: "s" }], patterns: { p: { bars: 1, tracks: { a: "C4:16" } } }, song: ["p"] };
ok(M.validate(base).ok, "minimal song is valid");
function broke(f, why) { var s = JSON.parse(JSON.stringify(base)); f(s); ok(!M.validate(s).ok, why); }
broke(function (s) { s.format = "x"; }, "wrong format");
broke(function (s) { s.bpm = 5; }, "bpm too low");
broke(function (s) { s.patterns.p.tracks.a = "C4:15"; }, "wrong step count");
broke(function (s) { s.patterns.p.tracks.zz = "C4:16"; }, "unknown track");
broke(function (s) { s.song = ["nope"]; }, "unknown pattern");
broke(function (s) { s.tracks[0].instrument = "q"; }, "unknown instrument");
broke(function (s) { s.instruments.s.wave = "fm"; }, "unknown wave");
broke(function (s) { s.instruments.s.adsr = [1, 2]; }, "bad adsr");
broke(function (s) { s.song = []; }, "empty song without stings");
broke(function (s) { s.echo = { beats: 1, feedback: 1, mix: .2 }; }, "echo feedback too high");
var threw = false; try { M.compile({}); } catch (e) { threw = true; } ok(threw, "compile refuses an invalid song");

// pitch: a one-bar A4 sine must measure 440 Hz
var tone = JSON.parse(JSON.stringify(base)); tone.instruments.s.adsr = [0, 0, 1, 0.01]; tone.bpm = 120; tone.patterns.p.tracks.a = "A4:16";
var r = M.render(tone, { sampleRate: 32000 }), f = pitch(r.stems[0].subarray(1000, r.length - 1000), 32000);
ok(Math.abs(f - 440) < 6, "A4 renders near 440 Hz, got " + f.toFixed(1));
ok(Math.abs(r.seconds - 2) < 1e-3, "one 4/4 bar at 120 bpm is 2 s, got " + r.seconds);

// determinism and loop shape for every shipped song
fs.readdirSync(path.join(__dirname, "..", "songs")).filter(function (x) { return /\.json$/.test(x); }).forEach(function (file) {
  var s = load(file), v = M.validate(s); ok(v.ok, file + " is valid " + v.errors.slice(0, 2));
  if (!v.ok) return;
  if (s.song.length) {
    var a = M.render(s, { sampleRate: 16000 }), b = M.render(s, { sampleRate: 16000 }), c = M.compile(s);
    ok(a.stems.every(function (st, i) { return sha(st) === sha(b.stems[i]); }), file + " renders identically twice");
    var bars = s.song.reduce(function (t, k) { return t + s.patterns[k].bars; }, 0), expect = bars * (s.stepsPerBar || 16) * 60 / s.bpm / ((s.stepsPerBar || 16) / 4);
    ok(Math.abs(a.seconds - expect) < 0.01, file + " loop length is " + expect.toFixed(2) + " s, got " + a.seconds.toFixed(2));
    var all = M.mix(a); ok(peak(all) <= 1 && peak(all) > .3, file + " peak in range: " + peak(all).toFixed(2));
    ok(rms(all) > .03, file + " is not silent, rms " + rms(all).toFixed(3));
    ok(a.stems.every(function (st) { return rms(st) > 0.002; }), file + " every layer makes sound");
    var edge = Math.abs(all[0] - all[all.length - 1]); ok(edge < .5, file + " loop seam jump " + edge.toFixed(2));
    ok(c.events.length > 50, file + " has notes");
    ok(rms(M.mix(a, 0)) < rms(all), file + " upper layers add energy");
  }
  Object.keys(s.stings || {}).forEach(function (name) { var st = M.renderSting(s, name, { sampleRate: 16000 });
    ok(peak(st.data) <= .85 && peak(st.data) > .3, file + " sting " + name + " peak " + peak(st.data).toFixed(2)); ok(st.seconds < 6, file + " sting " + name + " is short"); });
});
// wav header
var w = M.toWav(new Float32Array(100), 16000), dv = new DataView(w.buffer); ok(String.fromCharCode(w[0], w[1], w[2], w[3]) === "RIFF" && dv.getUint32(24, true) === 16000 && w.length === 244, "wav header");

console.log((bad ? "FAILED " + bad + " of " : "all ") + n + " checks" + (bad ? "" : " passed")); process.exit(bad ? 1 : 0);
