// Pure string physics, notes and units. No DOM here, so it can be tested in Node.

// ---------- units (factor to SI) ----------
export const LENGTH = { mm: 0.001, in: 0.0254 };
export const FORCE = { N: 1, kg: 9.80665, lb: 4.4482216152605 };
/** (lb/in) → (kg/m) */
export const LB_PER_IN = 0.45359237 / 0.0254;

export const toSI = (value, unit, table) => value * table[unit];
export const fromSI = (value, unit, table) => value / table[unit];
export const convert = (value, from, to, table) => value * table[from] / table[to];

// ---------- materials ----------
/**
 * rho — density, kg/m³.
 * k   — fill factor: real unit weight ÷ weight of a solid rod of the same outer diameter
 *       (1 for plain strings, fitted to published unit-weight tables for wound ones).
 * uts — ultimate tensile strength, Pa, as a function of diameter in mm (only where known).
 */
export const MATERIALS = {
  ps:  { name: "Сталь, гладкая",             rho: 7850, k: 1 },
  // music wire (ASTM A228): ≈3.0 GPa at Ø0.2 mm, ≈2.3 GPa at Ø1 mm
  hc:  { name: "Высокоуглеродистая сталь",   rho: 7840, k: 1, uts: dmm => 2.3e9 * dmm ** -0.165 },
  nw:  { name: "Никель, обмотка (электро)",  rho: 7850, k: 0.83 },
  ssw: { name: "Нерж. сталь, обмотка",       rho: 7850, k: 0.82 },
  pb:  { name: "Фосфорная бронза, обмотка",  rho: 8800, k: 0.78 },
  br:  { name: "Бронза 80/20, обмотка",      rho: 8600, k: 0.78 },
  bnw: { name: "Бас, никель, обмотка",       rho: 7850, k: 0.83 },
  ny:  { name: "Нейлон",                     rho: 1140, k: 1 },
  fc:  { name: "Флюорокарбон",               rho: 1780, k: 1 },
  nyw: { name: "Нейлон + посеребр. обмотка", rho: 4500, k: 0.8 },
  gut: { name: "Жила",                       rho: 1300, k: 1 },
};

const effRho = mat => MATERIALS[mat].rho * MATERIALS[mat].k;
/** linear density μ (kg/m) of a string of diameter d (m) */
export const unitWeight = (mat, d) => effRho(mat) * Math.PI * d * d / 4;
/** diameter (m) that gives linear density μ */
export const diameterFor = (mat, mu) => Math.sqrt(4 * mu / (Math.PI * effRho(mat)));

// ---------- Mersenne's law: f = √(T/μ) / 2L ----------
export const tensionOf = (mu, L, f) => mu * (2 * L * f) ** 2;
export const unitWeightFor = (T, L, f) => T / (2 * L * f) ** 2;
export const lengthFor = (mu, T, f) => Math.sqrt(T / mu) / (2 * f);
export const frequencyOf = (mu, T, L) => Math.sqrt(T / mu) / (2 * L);

/** breaking load (N) for materials with known strength, otherwise null */
export function breakingLoad(mat, d) {
  const uts = MATERIALS[mat].uts;
  return uts && d > 0 ? uts(d * 1000) * Math.PI * d * d / 4 : null;
}

/** comfort of a guitar string tension (N) */
export function tensionLevel(T) {
  const lb = T / FORCE.lb;
  if (lb < 11) return { cls: "warn", label: "слабовато" };
  if (lb > 22) return { cls: "bad", label: "туго" };
  return { cls: "ok", label: "норма" };
}
/** share of breaking load, % */
export const loadLevel = pct => (pct > 75 ? "bad" : pct > 60 ? "warn" : "ok");

// ---------- notes (12-TET) ----------
export const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const noteToMidi = (name, octave) => NOTES.indexOf(name) + (octave + 1) * 12;
export const midiToHz = (m, a4 = 440) => a4 * 2 ** ((m - 69) / 12);
export const midiName = m => NOTES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

/** "E2", "Bb1", "f#3" → MIDI number, or null */
export function parseNote(text) {
  const m = /^([A-G])(#|b)?(-?\d)$/i.exec(String(text).trim());
  if (!m) return null;
  const shift = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return NOTES.indexOf(m[1].toUpperCase()) + shift + (Number(m[3]) + 1) * 12;
}

export function transposeNote(text, semitones) {
  const m = parseNote(text);
  return m == null ? text : midiName(m + semitones);
}

/** 82.41 → "E2", 85 → "E2 +54 ц" */
export function hzToNote(f, a4 = 440) {
  const exact = 69 + 12 * Math.log2(f / a4);
  const m = Math.round(exact), cents = Math.round((exact - m) * 100);
  return midiName(m) + (cents ? ` ${cents > 0 ? "+" : ""}${cents} ц` : "");
}
