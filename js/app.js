import {
  LENGTH, FORCE, LB_PER_IN, MATERIALS, NOTES,
  toSI, convert, unitWeight, diameterFor, tensionOf, unitWeightFor, lengthFor, frequencyOf,
  breakingLoad, tensionLevel, loadLevel,
  noteToMidi, midiToHz, midiName, parseNote, transposeNote, hzToNote,
} from "./physics.js";
import { PRESETS } from "./presets.js";
import { attachRoller } from "./roller.js";
import { installAudioUnlock, pluck, strum, throttle } from "./audio.js";

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const num = id => parseFloat($(id).value);
const fmt = (v, digits = 2) => Number.isFinite(v)
  ? v.toLocaleString("ru-RU", { minimumFractionDigits: digits, maximumFractionDigits: digits })
  : "—";
const a4 = () => num("a4") || 440;
const FORCE_LABEL = { kg: "кг", lb: "фунт", N: "Н" };
const hint = html => `<div class="hint">${html}</div>`;

// ---------- unit system ----------
const SYSTEMS = { metric: { length: "mm", force: "kg" }, imperial: { length: "in", force: "lb" } };
let system = localStorage.getItem("strings-sys") === "imperial" ? "imperial" : "metric";
const metric = () => system === "metric";

// Number fields paired with a unit select. Each select remembers the unit its field is
// written in (data-unit), so switching units converts the number instead of reinterpreting it.
const UNIT_FIELDS = [
  { input: "s-len",   select: "s-len-u",   table: LENGTH },
  { input: "s-gauge", select: "s-gauge-u", table: LENGTH },
  { input: "s-ten",   select: "s-ten-u",   table: FORCE },
  { input: "t-len",   select: "t-len-u",   table: LENGTH },
];

function setFieldUnit({ input, select, table }, unit) {
  const sel = $(select), inp = $(input), v = parseFloat(inp.value);
  if (Number.isFinite(v)) inp.value = +convert(v, sel.dataset.unit, unit, table).toPrecision(5);
  sel.value = sel.dataset.unit = unit;
}

// Optional unit weight: g/m in metric, lb/in in imperial.
const uwToSI = (v, sys) => (sys === "metric" ? v / 1000 : v * LB_PER_IN);
const uwFromSI = (mu, sys) => (sys === "metric" ? mu * 1000 : mu / LB_PER_IN);

function setSystem(next) {
  system = next;
  localStorage.setItem("strings-sys", next);
  for (const b of $("sys").children) b.classList.toggle("on", b.dataset.sys === next);

  const { length, force } = SYSTEMS[next];
  for (const f of UNIT_FIELDS) setFieldUnit(f, f.table === LENGTH ? length : force);
  $("t-ten-u").value = force;
  $("t-gauge-u").value = length;

  const uw = $("s-uw"), v = parseFloat(uw.value);
  if (v > 0) uw.value = +uwFromSI(uwToSI(v, uw.dataset.sys), next).toPrecision(5);
  uw.dataset.sys = next;
  $("s-uw-l").textContent = metric()
    ? "Масса погонного метра, г/м (необязательно)"
    : "Удельный вес, фунт/дюйм (необязательно)";

  renderSingle();
  buildSet();
}

// ---------- shared result fragments ----------
function forceText(T) {
  const kg = `${fmt(T / FORCE.kg)} кг`, lb = `${fmt(T / FORCE.lb)} фунт`, n = `${fmt(T, 1)} Н`;
  return metric() ? [kg, `${n} · ${lb}`] : [lb, `${kg} · ${n}`];
}

const muLine = mu => hint(`μ = ${(mu * 1000).toFixed(4)} г/м (${(mu / LB_PER_IN).toExponential(4)} фунт/дюйм)`);

function breakLine(mat, d, T) {
  const B = breakingLoad(mat, d);
  if (!B || !(T > 0)) return "";
  const pct = T / B * 100, cls = loadLevel(pct);
  const load = metric() ? `${fmt(B / FORCE.kg, 1)} кг` : `${fmt(B / FORCE.lb, 1)} фунт`;
  return hint(`Разрыв ≈ ${load} · нагрузка <span class="${cls}">${fmt(pct, 0)} %</span> от разрывной`
    + (cls === "bad" ? " — риск обрыва" : ""));
}

// =====================================================================
// Single string
// =====================================================================
const MODE_FIELDS = {
  tension: ["pitch", "length", "material", "gauge", "uw"],
  gauge:   ["pitch", "length", "material", "tension"],
  length:  ["pitch", "material", "gauge", "tension", "uw"],
  pitch:   ["length", "material", "gauge", "tension", "uw"],
};
let mode = "tension";
let singleSound = { f: 0, t: 0 }; // what "Послушать" plays

function singleFrequency() {
  const hz = num("s-hz");
  return hz > 0 ? hz : midiToHz(noteToMidi($("s-note").value, +$("s-oct").value), a4());
}

function renderSingle() {
  for (const el of document.querySelectorAll("#single .field")) {
    el.hidden = !MODE_FIELDS[mode].includes(el.dataset.f);
  }
  const f = singleFrequency();
  $("s-freq-hint").textContent = `${fmt(f)} Гц`;

  const mat = $("s-mat").value;
  const L = toSI(num("s-len"), $("s-len-u").value, LENGTH);
  const d = toSI(num("s-gauge"), $("s-gauge-u").value, LENGTH);
  const T = toSI(num("s-ten"), $("s-ten-u").value, FORCE);
  const uw = num("s-uw");
  const mu = uw > 0 ? uwToSI(uw, system) : unitWeight(mat, d);
  const show = (big, alt, ...extra) => `<div class="big">${big}</div><div class="alt">${alt}</div>${extra.join("")}`;
  let html;

  switch (mode) {
    case "tension": {
      const t = tensionOf(mu, L, f), { cls, label } = tensionLevel(t), [big, alt] = forceText(t);
      html = show(big, `${alt} · <span class="${cls}">${label}</span>`, muLine(mu), breakLine(mat, d, t));
      singleSound = { f, t };
      break;
    }
    case "gauge": {
      const need = unitWeightFor(T, L, f), dd = diameterFor(mat, need);
      const inch = `${(dd / LENGTH.in).toFixed(4)}″`, mm = `${fmt(dd * 1000, 3)} мм`;
      const std = `ближайший стандартный калибр: .${String(Math.round(dd / LENGTH.in * 1000)).padStart(3, "0")}`;
      html = metric() ? show(mm, `${inch} · ${std}`) : show(inch, `${mm} · ${std}`);
      html += muLine(need) + breakLine(mat, dd, T);
      singleSound = { f, t: T };
      break;
    }
    case "length": {
      const l = lengthFor(mu, T, f);
      html = metric()
        ? show(`${fmt(l * 1000, 1)} мм`, `${fmt(l * 100, 1)} см · ${fmt(l / LENGTH.in)}″`)
        : show(`${fmt(l / LENGTH.in)}″`, `${fmt(l * 1000, 1)} мм`);
      html += breakLine(mat, d, T);
      singleSound = { f, t: T };
      break;
    }
    case "pitch": {
      const ff = frequencyOf(mu, T, L);
      html = show(`${fmt(ff)} Гц`, hzToNote(ff, a4())) + breakLine(mat, d, T);
      singleSound = { f: ff, t: T };
      break;
    }
  }
  $("s-out").innerHTML = html;
}

const demoSingle = throttle(() => pluck(singleSound.f, singleSound.t));

function initSingle() {
  for (const n of NOTES) $("s-note").add(new Option(n, n));
  for (let o = 0; o <= 8; o++) $("s-oct").add(new Option(o, o));
  for (const [key, m] of Object.entries(MATERIALS)) $("s-mat").add(new Option(m.name, key));
  $("s-note").value = "E";
  $("s-oct").value = "2";
  $("s-mat").value = "nw";

  $("mode").addEventListener("click", e => {
    const b = e.target.closest("button[data-mode]");
    if (!b) return;
    mode = b.dataset.mode;
    for (const x of $("mode").children) x.classList.toggle("on", x === b);
    renderSingle();
  });

  // any field change re-renders; unit selects are handled on "change" (they convert first)
  $("single").addEventListener("input", e => { if (!e.target.matches("select.unit")) renderSingle(); });
  for (const id of ["s-note", "s-oct"]) $(id).addEventListener("change", demoSingle);
  $("s-play").addEventListener("click", () => pluck(singleSound.f, singleSound.t));

  attachRoller($("s-oct"), {
    after: $("s-note").parentElement,
    bump: n => {
      const m = Math.min(119, Math.max(12, noteToMidi($("s-note").value, +$("s-oct").value) + n));
      $("s-note").value = NOTES[m % 12];
      $("s-oct").value = Math.floor(m / 12) - 1;
    },
    onChange: demoSingle,
  });
  attachRoller($("s-hz"), { step: 0.5, base: singleFrequency, onChange: demoSingle });
  attachRoller($("s-len"), { after: $("s-len").parentElement, step: () => ($("s-len-u").value === "mm" ? 1 : 0.05) });
  attachRoller($("s-gauge"), { after: $("s-gauge").parentElement, step: () => ($("s-gauge-u").value === "mm" ? 0.01 : 0.0005) });
  attachRoller($("s-ten"), { after: $("s-ten").parentElement, step: () => ({ kg: 0.1, lb: 0.2, N: 1 })[$("s-ten-u").value] });
  attachRoller($("s-uw"), { step: () => (metric() ? 0.05 : 0.000002) });
}

// =====================================================================
// String set
// =====================================================================
let rows = [];    // { note, mat, gauge } — gauge in inches, as string makers list it
let results = []; // per row: { f, t, name, pct } or null for an unreadable note

const gaugeUnit = () => $("t-gauge-u").value;
const shift = () => parseInt($("t-shift").value, 10) || 0;

const playRow = i => { const r = results[i]; if (r) pluck(r.f, r.t); };
const demoRow = throttle(playRow);
const demoChord = throttle(() => strum(results.filter(Boolean)));

function loadPreset(name) {
  const p = PRESETS[name];
  rows = p.strings.map(([note, mat, gauge]) => ({ note, mat, gauge }));
  const u = $("t-len-u").value;
  $("t-len").value = +convert(p.len, "in", u, LENGTH).toFixed(u === "mm" ? 1 : 2);
  $("t-shift").value = 0;
  buildSet();
}

/** Rebuild the rows (structure changed: preset, add/remove, gauge unit). */
function buildSet() {
  const gu = gaugeUnit(), label = gu === "mm" ? "Калибр, мм" : "Калибр, дюйм";
  $("t-gauge-h").textContent = label;
  const body = $("t-body"), tpl = $("t-row").content.firstElementChild;
  body.replaceChildren(...rows.map((r, i) => {
    const tr = tpl.cloneNode(true);
    tr.dataset.i = i;
    tr.querySelector(".c-idx").textContent = i + 1;
    const note = tr.querySelector('[data-k="note"]');
    const gauge = tr.querySelector('[data-k="gauge"]');
    note.value = r.note;
    tr.querySelector('[data-k="mat"]').value = r.mat;
    gauge.step = gu === "mm" ? 0.01 : 0.001;
    gauge.value = +convert(r.gauge, "in", gu, LENGTH).toFixed(gu === "mm" ? 3 : 4);
    tr.querySelector(".c-gauge").dataset.label = label;
    attachRoller(note, { bump: n => { note.value = transposeNote(note.value, n); }, onChange: () => demoRow(i) });
    attachRoller(gauge);
    return tr;
  }));
  updateSet();
}

const SHIFT_WORDS = { 1: "на полтона", 2: "на тон", 12: "на октаву" };
function describeShift(s) {
  if (!s) return "исходный строй";
  const n = Math.abs(s), dir = s < 0 ? "ниже" : "выше";
  const plural = n % 10 === 1 && n % 100 !== 11 ? "полутон" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "полутона" : "полутонов";
  return `${SHIFT_WORDS[n] || `на ${n} ${plural}`} ${dir}`;
}

/** Recalculate and refresh numbers without rebuilding the rows. */
function updateSet() {
  const L = toSI(num("t-len"), $("t-len-u").value, LENGTH);
  const s = shift(), fu = $("t-ten-u").value;

  results = rows.map(r => {
    const m = parseNote(r.note);
    if (m == null) return null;
    const f = midiToHz(m + s, a4()), d = r.gauge * LENGTH.in;
    const t = tensionOf(unitWeight(r.mat, d), L, f);
    const B = breakingLoad(r.mat, d);
    return { f, t, name: midiName(m + s), pct: B ? t / B * 100 : null };
  });

  const max = Math.max(1, ...results.map(r => r?.t ?? 0));
  let total = 0;
  for (const tr of $("t-body").children) {
    const r = results[tr.dataset.i];
    const cells = { hz: tr.querySelector(".c-hz"), ten: tr.querySelector(".c-ten"), bar: tr.querySelector(".bar i") };
    if (!r || !Number.isFinite(r.t)) {
      cells.hz.textContent = "нота?"; cells.ten.textContent = "—"; cells.bar.style.width = "0";
      continue;
    }
    total += r.t;
    cells.hz.textContent = s ? `${r.name} · ${fmt(r.f)}` : fmt(r.f);
    cells.ten.innerHTML = `<span class="${tensionLevel(r.t).cls}">${fmt(r.t / FORCE[fu])}</span> ${FORCE_LABEL[fu]}`
      + (r.pct ? `<div class="brk ${loadLevel(r.pct)}" title="Доля от разрывной нагрузки">${fmt(r.pct, 0)} % разрыв.</div>` : "");
    cells.bar.style.width = `${r.t / max * 100}%`;
  }
  $("t-total").textContent = `${fmt(total / FORCE[fu], 1)} ${FORCE_LABEL[fu]}`;

  // tuning line, low string → high string, without octaves
  const names = results.filter(Boolean).sort((a, b) => a.f - b.f).map(r => r.name.replace(/-?\d+$/, ""));
  $("t-tuning").textContent = names.length ? `${names.join(" ")} · ${describeShift(s)}` : "";
  $("t-reset").hidden = !s;
}

function setShift(s) {
  $("t-shift").value = Math.max(-24, Math.min(24, s));
  updateSet();
  demoChord();
}

function initSet() {
  for (const name of Object.keys(PRESETS)) $("t-preset").add(new Option(name, name));
  const matSelect = $("t-row").content.querySelector('[data-k="mat"]');
  for (const [key, m] of Object.entries(MATERIALS)) matSelect.add(new Option(m.name, key));

  $("t-preset").addEventListener("change", e => loadPreset(e.target.value));
  for (const id of ["t-len", "t-ten-u"]) $(id).addEventListener("input", updateSet);
  $("t-shift").addEventListener("input", () => { updateSet(); demoChord(); });
  $("t-gauge-u").addEventListener("change", buildSet);
  $("t-strum").addEventListener("click", () => strum(results.filter(Boolean)));
  $("t-add").addEventListener("click", () => { rows.push({ note: "E2", mat: "nw", gauge: 0.046 }); buildSet(); });
  $("t-reset").addEventListener("click", () => setShift(0));
  for (const b of document.querySelectorAll("[data-shift]")) {
    b.addEventListener("click", () => setShift(shift() + Number(b.dataset.shift)));
  }

  // row events are delegated to the table body
  const body = $("t-body");
  body.addEventListener("input", e => {
    const k = e.target.dataset.k, r = rows[e.target.closest("tr").dataset.i];
    if (!k || !r) return;
    r[k] = k === "gauge" ? convert(parseFloat(e.target.value), gaugeUnit(), "in", LENGTH) : e.target.value;
    updateSet();
  });
  body.addEventListener("change", e => {
    if (e.target.dataset.k === "note") demoRow(+e.target.closest("tr").dataset.i);
  });
  body.addEventListener("click", e => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    const i = +e.target.closest("tr").dataset.i;
    if (act === "play") playRow(i);
    if (act === "del") { rows.splice(i, 1); buildSet(); }
  });

  attachRoller($("t-len"), { after: $("t-len").parentElement, step: () => ($("t-len-u").value === "mm" ? 1 : 0.05) });
  attachRoller($("t-shift"), { after: $("t-shift").parentElement, step: 1, onChange: demoChord });
}

// =====================================================================
// Start
// =====================================================================
installAudioUnlock();
initSingle();
initSet();

for (const f of UNIT_FIELDS) {
  const sel = $(f.select);
  sel.dataset.unit = sel.value;
  sel.addEventListener("change", () => {
    const unit = sel.value;
    setFieldUnit(f, unit);
    renderSingle();
    updateSet();
  });
}
$("sys").addEventListener("click", e => {
  const s = e.target.closest("button[data-sys]")?.dataset.sys;
  if (s && s !== system) setSystem(s);
});
$("a4").addEventListener("input", () => { renderSingle(); updateSet(); });

// HTML defaults are written in imperial units; setSystem converts them to the saved system.
$("s-uw").dataset.sys = "imperial";
rows = PRESETS[$("t-preset").value].strings.map(([note, mat, gauge]) => ({ note, mat, gauge }));
setSystem(system);
