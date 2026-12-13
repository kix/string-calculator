// Run: node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LENGTH, FORCE, convert, unitWeight, diameterFor, tensionOf, unitWeightFor, lengthFor, frequencyOf,
  breakingLoad, midiToHz, noteToMidi, parseNote, transposeNote, hzToNote,
} from "../js/physics.js";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${actual} ≉ ${expected} ± ${tol}`);
const lbTension = (mat, gaugeIn, note, scaleIn = 25.5) =>
  tensionOf(unitWeight(mat, gaugeIn * LENGTH.in), scaleIn * LENGTH.in, midiToHz(parseNote(note))) / FORCE.lb;

test("notes", () => {
  near(midiToHz(noteToMidi("A", 4)), 440, 1e-9, "A4");
  near(midiToHz(parseNote("E2")), 82.4069, 1e-3, "E2");
  assert.equal(parseNote("Bb1"), parseNote("A#1"));
  assert.equal(parseNote("x9"), null);
  assert.equal(transposeNote("E2", -1), "D#2");
  assert.equal(transposeNote("B3", 1), "C4");
  assert.equal(hzToNote(440), "A4");
});

test("plain steel matches D'Addario EXL110 (±0.3 lb)", () => {
  near(lbTension("ps", 0.010, "E4"), 16.2, 0.3, ".010 E4");
  near(lbTension("ps", 0.013, "B3"), 15.4, 0.3, ".013 B3");
  near(lbTension("ps", 0.017, "G3"), 16.6, 0.3, ".017 G3");
});

test("nickel wound within ±5 % of D'Addario EXL110", () => {
  for (const [g, note, ref] of [[0.026, "D3", 18.4], [0.036, "A2", 19.5], [0.046, "E2", 17.5]]) {
    near(lbTension("nw", g, note), ref, ref * 0.05, `.${g * 1000} ${note}`);
  }
});

test("Mersenne's law round-trips", () => {
  const mu = unitWeight("nw", 1.2e-3), L = 0.648, f = 82.41, T = tensionOf(mu, L, f);
  near(unitWeightFor(T, L, f), mu, 1e-12, "μ");
  near(lengthFor(mu, T, f), L, 1e-9, "L");
  near(frequencyOf(mu, T, L), f, 1e-9, "f");
  near(diameterFor("nw", mu), 1.2e-3, 1e-12, "d");
});

test("unit conversion", () => {
  near(convert(25.5, "in", "mm", LENGTH), 647.7, 1e-9, "25.5″");
  near(convert(17.5, "lb", "kg", FORCE), 7.9379, 1e-3, "17.5 lb");
});

test("breaking load only where strength is known", () => {
  assert.equal(breakingLoad("nw", 1e-3), null);
  const B = breakingLoad("hc", 0.254e-3) / FORCE.kg;
  near(B, 14.9, 0.2, ".010 high carbon breaking load, kg");
});
