/* shadw-music: a tiny JSON music format, a deterministic synth and a browser player. No dependencies.
   Format "shadw-music/1" is described in SPEC.md. Works in Node (validate, compile, render, toWav)
   and in browsers (the same, plus createPlayer for Web Audio). */
(function (root, factory) { if (typeof module === "object" && module.exports) module.exports = factory(); else root.ShadwMusic = factory(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var FORMAT = "shadw-music/1";
  var NOTE_RE = /^[A-G][#b]?-?\d$/, TOKEN_RE = /^(-|x|[A-G][#b]?-?\d(?:\+[A-G][#b]?-?\d)*)(?::(\d+))?(?:@(\d*\.?\d+))?$/;
  var SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var WAVES = ["sine", "triangle", "square", "saw", "noise"], DRUMS = ["kick", "snare", "hat", "openhat", "clap"];

  function midi(name) { var m = /^([A-G])([#b]?)(-?\d)$/.exec(name); if (!m) throw new Error("bad note " + name); return 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0); }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // Parse one track string into events. Returns { events:[{step,len,notes:[midi]|null,drum:bool,vel}], steps }.
  function parseTrack(str, where, errors) {
    var out = [], step = 0, toks = String(str).split(/\s+/).filter(function (t) { return t && t !== "|"; });
    toks.forEach(function (t) {
      var m = TOKEN_RE.exec(t); if (!m) { errors.push(where + ": bad token '" + t + "'"); return; }
      var len = m[2] ? +m[2] : 1, vel = m[3] ? +m[3] : 1; if (len < 1) { errors.push(where + ": zero length in '" + t + "'"); len = 1; }
      if (m[1] === "-") { step += len; return; }
      if (m[1] === "x") out.push({ step: step, len: len, drum: true, notes: null, vel: vel });
      else out.push({ step: step, len: len, drum: false, notes: m[1].split("+").map(midi), vel: vel });
      step += len;
    });
    return { events: out, steps: step };
  }

  function validate(song) {
    var e = [], isObj = function (o) { return o && typeof o === "object" && !Array.isArray(o); };
    if (!isObj(song)) return { ok: false, errors: ["song must be an object"] };
    if (song.format !== FORMAT) e.push("format must be '" + FORMAT + "'");
    if (typeof song.title !== "string" || !song.title) e.push("title is required");
    if (!(song.bpm >= 30 && song.bpm <= 300)) e.push("bpm must be 30..300");
    var spb = song.stepsPerBar == null ? 16 : song.stepsPerBar; if (!(spb >= 2 && spb <= 64 && spb % 1 === 0)) e.push("stepsPerBar must be an integer 2..64");
    if (song.swing != null && !(song.swing >= 0 && song.swing <= 0.5)) e.push("swing must be 0..0.5");
    var ins = song.instruments; if (!isObj(ins) || !Object.keys(ins).length) e.push("instruments is required");
    else Object.keys(ins).forEach(function (k) { var i = ins[k], w = "instrument " + k;
      if (!isObj(i)) { e.push(w + " must be an object"); return; }
      if (i.drum != null) { if (DRUMS.indexOf(i.drum) < 0) e.push(w + ": drum must be one of " + DRUMS.join(", ")); }
      else if (WAVES.indexOf(i.wave) < 0) e.push(w + ": wave must be one of " + WAVES.join(", "));
      if (i.adsr != null && !(Array.isArray(i.adsr) && i.adsr.length === 4 && i.adsr.every(function (n) { return typeof n === "number" && n >= 0 && n <= 10; }))) e.push(w + ": adsr must be [attack, decay, sustain, release] numbers 0..10");
      if (i.gain != null && !(i.gain >= 0 && i.gain <= 2)) e.push(w + ": gain must be 0..2");
      if (i.lp != null && !(i.lp >= 50 && i.lp <= 20000)) e.push(w + ": lp must be 50..20000 Hz");
      if (i.voices != null && !(i.voices >= 1 && i.voices <= 4 && i.voices % 1 === 0)) e.push(w + ": voices must be 1..4");
    });
    var ids = {};
    if (!Array.isArray(song.tracks) || !song.tracks.length) e.push("tracks is required");
    else song.tracks.forEach(function (t, n) { var w = "tracks[" + n + "]";
      if (!isObj(t) || typeof t.id !== "string") { e.push(w + ": id is required"); return; }
      if (ids[t.id]) e.push(w + ": duplicate id " + t.id); ids[t.id] = 1;
      if (!ins || !ins[t.instrument]) e.push(w + ": unknown instrument " + t.instrument);
      if (t.layer != null && !(t.layer >= 0 && t.layer <= 7 && t.layer % 1 === 0)) e.push(w + ": layer must be an integer 0..7");
    });
    function checkBlock(b, w) {
      if (!isObj(b)) { e.push(w + " must be an object"); return; }
      if (!(b.bars >= 1 && b.bars <= 64 && b.bars % 1 === 0)) { e.push(w + ": bars must be an integer 1..64"); return; }
      if (!isObj(b.tracks)) { e.push(w + ": tracks is required"); return; }
      Object.keys(b.tracks).forEach(function (id) {
        if (!ids[id]) { e.push(w + ": unknown track " + id); return; }
        var errs = [], p = parseTrack(b.tracks[id], w + "." + id, errs); errs.forEach(function (x) { e.push(x); });
        if (!errs.length && p.steps !== b.bars * spb) e.push(w + "." + id + ": has " + p.steps + " steps, needs " + b.bars * spb + " (" + b.bars + " bars x " + spb + ")");
      });
    }
    var pats = song.patterns || {}; if (!isObj(pats)) e.push("patterns must be an object"); else Object.keys(pats).forEach(function (k) { checkBlock(pats[k], "pattern " + k); });
    var stings = song.stings || {}; if (!isObj(stings)) e.push("stings must be an object"); else Object.keys(stings).forEach(function (k) { checkBlock(stings[k], "sting " + k); });
    if (!Array.isArray(song.song)) e.push("song must be an array of pattern names (may be empty when stings exist)");
    else { song.song.forEach(function (n, i) { if (!pats[n]) e.push("song[" + i + "]: unknown pattern " + n); }); if (!song.song.length && !Object.keys(stings).length) e.push("a song needs patterns in `song`, or at least one sting"); }
    if (song.echo != null) { var o = song.echo; if (!isObj(o) || !(o.beats > 0 && o.beats <= 4) || !(o.feedback >= 0 && o.feedback < 0.95) || !(o.mix >= 0 && o.mix <= 1)) e.push("echo needs beats 0..4, feedback 0..0.95, mix 0..1"); }
    return { ok: !e.length, errors: e };
  }

  // Turn a block (pattern, sting or the whole song) into timed events in seconds.
  function stepSeconds(song, bpm) { return 60 / (bpm || song.bpm) / ((song.stepsPerBar || 16) / 4); }
  function blockEvents(song, block, startStep, bpm) {
    var spb = song.stepsPerBar || 16, sd = stepSeconds(song, bpm), sw = song.swing || 0, out = [];
    song.tracks.forEach(function (t) {
      if (!block.tracks[t.id]) return;
      parseTrack(block.tracks[t.id], "", []).events.forEach(function (ev) {
        var s = startStep + ev.step, t0 = s * sd + (s % 2 === 1 ? sw * sd : 0);
        out.push({ track: t.id, instrument: t.instrument, layer: t.layer || 0, gain: t.gain == null ? 1 : t.gain, t: t0, dur: ev.len * sd, notes: ev.notes, drum: ev.drum, vel: ev.vel });
      });
    });
    out.sort(function (a, b) { return a.t - b.t || (a.track < b.track ? -1 : a.track > b.track ? 1 : 0); });
    return out;
  }
  function compile(song) {
    var v = validate(song); if (!v.ok) throw new Error("invalid song: " + v.errors[0]);
    var spb = song.stepsPerBar || 16, step = 0, events = [];
    song.song.forEach(function (n) { var b = song.patterns[n]; blockEvents(song, b, step, song.bpm).forEach(function (x) { events.push(x); }); step += b.bars * spb; });
    return { events: events, steps: step, seconds: step * stepSeconds(song), layers: layerCount(song) };
  }
  function layerCount(song) { return song.tracks.reduce(function (m, t) { return Math.max(m, (t.layer || 0) + 1); }, 1); }

  // ---- synth (pure JS, deterministic) ----
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function wave(kind, ph) { var p = ph - Math.floor(ph); switch (kind) { case "sine": return Math.sin(6.283185307 * p); case "triangle": return p < .5 ? 4 * p - 1 : 3 - 4 * p; case "square": return p < .5 ? 1 : -1; case "saw": return 2 * p - 1; } return 0; }
  function adsrAt(a, d, s, r, t, hold) { // t seconds since note on; hold = seconds the key is down
    var g; if (t < a) g = a ? t / a : 1; else if (t < a + d) g = 1 - (1 - s) * ((t - a) / (d || 1)); else g = s;
    if (t > hold) { var gh = hold < a ? (a ? hold / a : 1) : hold < a + d ? 1 - (1 - s) * ((hold - a) / (d || 1)) : s; g = gh * Math.max(0, 1 - (t - hold) / (r || 1e-3)); }
    return g; }
  var DRUM = { kick: { len: .35 }, snare: { len: .25 }, clap: { len: .22 }, hat: { len: .07 }, openhat: { len: .3 } };

  function addNote(buf, sr, ev, ins, wrap, seed) {
    var N = buf.length, g0 = (ins.gain == null ? 1 : ins.gain) * ev.gain * ev.vel, t0 = Math.round(ev.t * sr), i, k;
    var put = function (i2, v) { var j = t0 + i2; if (j >= N) { if (!wrap) return; j %= N; } buf[j] += v; };
    if (ins.drum) {
      var D = DRUM[ins.drum], n = Math.ceil(D.len * sr), r = rng(seed), lp = 0, prev = 0, ph = 0;
      for (i = 0; i < n; i++) { var t = i / sr, v = 0, nz = r() * 2 - 1;
        if (ins.drum === "kick") { var f = 45 + 110 * Math.exp(-t * 30); ph += f / sr; v = Math.sin(6.283185 * ph) * Math.exp(-t * 11) + (t < .004 ? .3 * nz : 0); }
        else if (ins.drum === "snare") { lp += .5 * (nz - lp); v = (lp * Math.exp(-t * 16)) * .9 + Math.sin(6.283185 * 190 * t) * Math.exp(-t * 28) * .5; }
        else if (ins.drum === "clap") { var env = Math.exp(-t * 22) * (1 + (t % .012 < .004 ? .6 : 0)); lp += .45 * (nz - lp); v = lp * env; }
        else { var hp = nz - prev; prev = nz; v = hp * Math.exp(-t * (ins.drum === "hat" ? 70 : 14)) * .6; }
        put(i, v * g0); }
      return;
    }
    var ad = ins.adsr || [0.01, 0.1, 0.7, 0.15], a = ad[0], d = ad[1], s = ad[2], rel = ad[3], hold = ev.dur, total = hold + rel, n2 = Math.ceil(total * sr);
    var voices = ins.voices || 1, det = ins.detune || 0, lpHz = ins.lp, alpha = lpHz ? 1 - Math.exp(-6.283185 * lpHz / sr) : 1;
    ev.notes.forEach(function (m) {
      var ph = [], fr = [], fl = 0, vib = ins.vibrato || 0, rr = rng(seed + m);
      for (k = 0; k < voices; k++) { var cents = voices === 1 ? 0 : det * (k / (voices - 1) * 2 - 1); fr.push(hz(m) * Math.pow(2, cents / 1200)); ph.push(rr()); }
      var norm = g0 / Math.sqrt(ev.notes.length * voices);
      for (i = 0; i < n2; i++) { var t = i / sr, sum = 0, mod = vib ? 1 + vib * Math.sin(6.283185 * 5.2 * t) / 100 : 1;
        for (k = 0; k < voices; k++) { ph[k] += fr[k] * mod / sr; sum += ins.wave === "noise" ? rr() * 2 - 1 : wave(ins.wave, ph[k]); }
        fl += alpha * (sum - fl); put(i, (lpHz ? fl : sum) * adsrAt(a, d, s, rel, t, hold) * norm); }
    });
  }
  function echo(buf, sr, spec, bps) {
    var D = Math.max(1, Math.round(spec.beats * 60 / (bps) * sr)), N = buf.length, out = new Float32Array(N), i;
    var dl = new Float32Array(buf); for (var pass = 0; pass < 2; pass++) for (i = 0; i < N; i++) { var j = (i - D + N * 4) % N; dl[i] = buf[i] + dl[j] * spec.feedback; }
    for (i = 0; i < N; i++) out[i] = buf[i] * (1 - spec.mix * .5) + dl[(i - D + N * 4) % N] * spec.mix;
    return out;
  }
  // Render a song to one Float32Array per layer ("stems"). The loop is seamless: tails wrap around the end.
  function render(song, opts) {
    opts = opts || {}; var sr = opts.sampleRate || 32000, c = compile(song), N = Math.max(1, Math.round(c.seconds * sr)), stems = [], L = c.layers, i;
    for (i = 0; i < L; i++) stems.push(new Float32Array(N));
    c.events.forEach(function (ev, n) { addNote(stems[ev.layer], sr, ev, song.instruments[ev.instrument], true, 1000 + n * 7919); });
    if (song.echo) for (i = 0; i < L; i++) stems[i] = echo(stems[i], sr, song.echo, song.bpm);
    normalize(stems, song.level == null ? .85 : song.level);
    return { sampleRate: sr, length: N, seconds: N / sr, layers: L, stems: stems, bpm: song.bpm, title: song.title };
  }
  function normalize(stems, level) { var N = stems[0].length, peak = 1e-9, i, k; for (i = 0; i < N; i++) { var s = 0; for (k = 0; k < stems.length; k++) s += stems[k][i]; if (Math.abs(s) > peak) peak = Math.abs(s); } var f = level / peak; stems.forEach(function (b) { for (var j = 0; j < b.length; j++) b[j] *= f; }); }
  // Mix stems up to and including `layer` into one buffer.
  function mix(r, layer) { var out = new Float32Array(r.length), k = Math.min(layer == null ? r.layers - 1 : layer, r.layers - 1); for (var j = 0; j <= k; j++) for (var i = 0; i < r.length; i++) out[i] += r.stems[j][i]; return out; }
  // One-shot sting: no loop, with its tail.
  function renderSting(song, name, opts) {
    opts = opts || {}; var sr = opts.sampleRate || 32000, b = song.stings && song.stings[name]; if (!b) throw new Error("no sting " + name);
    var v = validate(song); if (!v.ok) throw new Error("invalid song: " + v.errors[0]);
    var ev = blockEvents(song, b, 0, b.bpm || song.bpm), tail = 1.2, end = ev.reduce(function (m, x) { return Math.max(m, x.t + x.dur); }, 0), N = Math.round((end + tail) * sr), buf = new Float32Array(N);
    ev.forEach(function (x, n) { addNote(buf, sr, x, song.instruments[x.instrument], false, 5000 + n * 104729); });
    var peak = 1e-9, i; for (i = 0; i < N; i++) if (Math.abs(buf[i]) > peak) peak = Math.abs(buf[i]); var f = (b.level == null ? .8 : b.level) / peak; for (i = 0; i < N; i++) buf[i] *= f;
    var fade = Math.min(N, Math.round(.05 * sr)); for (i = 0; i < fade; i++) buf[N - 1 - i] *= i / fade;
    return { sampleRate: sr, length: N, seconds: N / sr, data: buf };
  }
  function toWav(data, sr) { var N = data.length, b = new Uint8Array(44 + N * 2), v = new DataView(b.buffer), w = function (o, s) { for (var i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, "RIFF"); v.setUint32(4, 36 + N * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, N * 2, true);
    for (var i = 0; i < N; i++) { var s = Math.max(-1, Math.min(1, data[i])); v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true); } return b; }

  // ---- browser player (Web Audio) ----
  // var p = ShadwMusic.createPlayer(song); p.play(); p.setIntensity(2); p.sting("coin"); p.setVolume(.5); p.stop();
  // Call play() or sting() from a user gesture (a click or touch) so the browser lets audio start.
  function createPlayer(song, opts) {
    opts = opts || {}; var Ctx = opts.AudioContext || (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)); if (!Ctx) throw new Error("Web Audio is not available");
    var v = validate(song); if (!v.ok) throw new Error("invalid song: " + v.errors[0]);
    var ctx = null, master = null, rendered = null, gains = [], srcs = [], level = 0, vol = opts.volume == null ? .6 : opts.volume, playing = false, stingCache = {};
    var sr = opts.sampleRate || 32000;
    function init() { if (ctx) return; ctx = opts.context || new Ctx(); master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination); }
    function buf(data, rate) { var b = ctx.createBuffer(1, data.length, rate); b.getChannelData(0).set(data); return b; }
    function start() { init(); if (ctx.state === "suspended" && ctx.resume) ctx.resume();
      if (playing || !song.song.length) return; if (!rendered) rendered = render(song, { sampleRate: sr });
      gains = []; srcs = []; var t = ctx.currentTime + .05;
      rendered.stems.forEach(function (st, i) { var s = ctx.createBufferSource(); s.buffer = buf(st, sr); s.loop = true; var g = ctx.createGain(); g.gain.value = i <= level ? 1 : 0; s.connect(g); g.connect(master); s.start(t); gains.push(g); srcs.push(s); });
      playing = true; }
    return {
      song: song, get playing() { return playing; }, get layers() { return layerCount(song); },
      play: start,
      stop: function (fade) { if (!playing) return; var t = ctx.currentTime, f = fade == null ? .6 : fade; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + f);
        var old = srcs; setTimeout(function () { old.forEach(function (s) { try { s.stop(); } catch (e) { } }); if (master) master.gain.value = vol; }, f * 1000 + 60); playing = false; srcs = []; gains = []; },
      // 0 = bed only; each higher level fades one more layer in. Fractions blend.
      setIntensity: function (n) { level = Math.max(0, Math.min(layerCount(song) - 1, n)); if (!playing) return; var t = ctx.currentTime; gains.forEach(function (g, i) { var target = Math.max(0, Math.min(1, level - i + 1)); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(target, t + 1.2); }); },
      setVolume: function (x) { vol = Math.max(0, Math.min(1, x)); if (master) master.gain.value = vol; },
      sting: function (name, o) { init(); if (ctx.state === "suspended" && ctx.resume) ctx.resume(); if (!stingCache[name]) { var r = renderSting(song, name, { sampleRate: sr }); stingCache[name] = buf(r.data, sr); }
        var s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = o && o.gain != null ? o.gain : 1; s.buffer = stingCache[name]; s.connect(g); g.connect(master); s.start(); },
      destroy: function () { this.stop(0); }
    };
  }

  return { FORMAT: FORMAT, validate: validate, compile: compile, parseTrack: parseTrack, midi: midi, hz: hz, render: render, renderSting: renderSting, mix: mix, toWav: toWav, createPlayer: createPlayer, layerCount: layerCount };
});
