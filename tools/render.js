#!/usr/bin/env node
// node tools/render.js <song.json> <out.wav> [--layer N] [--sting NAME] [--rate 32000]
var fs = require("fs"), M = require("../src/shadw-music.js"), a = process.argv.slice(2);
function opt(n, d) { var i = a.indexOf("--" + n); return i < 0 ? d : a[i + 1]; }
if (a.length < 2) { console.error("usage: node tools/render.js <song.json> <out.wav> [--layer N] [--sting NAME] [--rate 32000]"); process.exit(2); }
var song = JSON.parse(fs.readFileSync(a[0], "utf8")), rate = +opt("rate", 32000), st = opt("sting", null), data, sr = rate;
if (st) data = M.renderSting(song, st, { sampleRate: rate }).data; else { var r = M.render(song, { sampleRate: rate }); data = M.mix(r, opt("layer", null) == null ? null : +opt("layer", 0)); }
fs.writeFileSync(a[1], M.toWav(data, sr)); console.log("wrote " + a[1] + " (" + (data.length / sr).toFixed(1) + " s)");
