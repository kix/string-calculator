// Plucked-string synthesis (Karplus–Strong) with the workarounds iOS Safari needs.
import { FORCE } from "./physics.js";

let ctx = null;
let silentEl = null;

// A tiny silent WAV. Looping it moves iOS audio from the ringer channel to the media
// channel, so sound works with the mute switch on (Safari without navigator.audioSession).
function silentWav() {
  const n = 800, bytes = new Uint8Array(44 + n), v = new DataView(bytes.buffer);
  const ascii = (at, s) => [...s].forEach((c, i) => { bytes[at + i] = c.charCodeAt(0); });
  ascii(0, "RIFF"); v.setUint32(4, 36 + n, true); ascii(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  ascii(36, "data"); v.setUint32(40, n, true); bytes.fill(128, 44);
  return "data:audio/wav;base64," + btoa(String.fromCharCode(...bytes));
}

/** Create/resume the audio context. Must run synchronously inside a user gesture on iOS. */
function unlock() {
  if (!ctx) {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* unsupported */ }
    const AC = window.AudioContext || window.webkitAudioContext;
    try { ctx = new AC({ latencyHint: "interactive" }); } catch { ctx = new AC(); }
    // one silent sample through Web Audio completes the unlock on old iOS
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  }
  if (ctx.state !== "running") ctx.resume();
  if (!navigator.audioSession) {
    if (!silentEl) {
      silentEl = Object.assign(document.createElement("audio"), { loop: true, preload: "auto", src: silentWav() });
      silentEl.setAttribute("playsinline", "");
      silentEl.setAttribute("x-webkit-airplay", "deny");
    }
    if (silentEl.paused) silentEl.play().catch(() => {});
  }
}

export function installAudioUnlock() {
  for (const ev of ["pointerdown", "touchend", "click", "keydown"]) {
    document.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) silentEl?.pause();
    else if (ctx && ctx.state !== "running") ctx.resume();
  });
}

// ---------- synthesis ----------
const cache = new Map(); // key → AudioBuffer (small LRU: rollers replay the same notes a lot)
const CACHE_SIZE = 48;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function synthesize(f, tensionN) {
  const lb = tensionN / FORCE.lb;
  const key = `${f.toFixed(2)}|${Math.round(lb)}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }

  // The loop delay is N + ½ samples (the averaging filter adds half a sample), so pick the
  // buffer's sample rate that makes the pitch exact; the context resamples on playback.
  const N = Math.max(2, Math.round(44100 / f));
  const rate = clamp((N + 0.5) * f, 22050, 96000); // range every Safari accepts

  // Tighter strings sound brighter and ring longer; low notes ring longer than high ones.
  const brightness = clamp(0.45 + lb / 40, 0.35, 0.98);
  const t60 = clamp(1.2 + lb / 10, 0.6, 6) * clamp(Math.sqrt(220 / f), 0.5, 1.6);
  const g = 0.5 * 10 ** (-3 / (t60 * f)); // averaging × per-period loss for −60 dB over t60
  const seconds = Math.min(3.5, t60 * 1.1);

  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const out = buffer.getChannelData(0);
  const ring = new Float32Array(N);
  for (let i = 0, lp = 0; i < N; i++) { // low-passed noise burst = the pluck
    lp += brightness * (Math.random() * 2 - 1 - lp);
    ring[i] = lp;
  }
  for (let n = 0, i = 0; n < out.length; n++) {
    const next = i + 1 === N ? 0 : i + 1;
    out[n] = ring[i];
    ring[i] = g * (ring[i] + ring[next]);
    i = next;
  }

  cache.set(key, buffer);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return buffer;
}

/** Play a plucked string: frequency f (Hz), tension (N), start after `delay` seconds. */
export function pluck(f, tensionN = 75, delay = 0) {
  if (!(f > 20 && f < 5000)) return;
  unlock();
  const src = ctx.createBufferSource();
  src.buffer = synthesize(f, tensionN);
  const gain = ctx.createGain();
  gain.gain.value = 0.35;
  src.connect(gain).connect(ctx.destination);
  src.start(ctx.currentTime + 0.02 + delay);
}

/** Strum [{f, t}] from the lowest string up. */
export function strum(strings) {
  [...strings].filter(s => s.f > 0).sort((a, b) => a.f - b.f)
    .forEach((s, i) => pluck(s.f, s.t, i * 0.045));
}

/** Wrap fn so rapid calls run at most every `ms`, always including the last call. */
export function throttle(fn, ms = 90) {
  let last = 0, timer;
  return (...args) => {
    clearTimeout(timer);
    const run = () => { last = performance.now(); fn(...args); };
    const wait = ms - (performance.now() - last);
    if (wait <= 0) run(); else timer = setTimeout(run, wait);
  };
}
