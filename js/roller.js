// "Roller": a ridged strip under a field. Drag it sideways (faster = bigger steps),
// scroll it with the wheel, or focus it and use the arrow keys. Shift = finer steps.

const PITCH = 9; // px between ridges = px of drag per step
const decimals = x => (String(x).split(".")[1] || "").length;

/**
 * @param {HTMLInputElement|HTMLSelectElement} input  field the roller changes; it gets an "input" event
 * @param {object}   o
 * @param {number|() => number} [o.step]  step size (default: the input's step attribute)
 * @param {(n: number) => void}  [o.bump] custom change by n steps (replaces numeric stepping)
 * @param {() => number} [o.base]  value to start from when the input is empty
 * @param {Element}  [o.after]    insert the roller after this element (default: the input)
 * @param {() => void} [o.onChange] called after every change
 */
export function attachRoller(input, { step, bump, base, after = input, onChange } = {}) {
  const el = document.createElement("div");
  el.className = "roller";
  el.tabIndex = 0;
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", "Подстройка значения");
  el.innerHTML = "<i></i>";
  after.after(el);
  const ridges = el.firstChild;

  const change = (n, fine) => {
    if (bump) {
      bump(n);
    } else {
      let st = (typeof step === "function" ? step() : step) || parseFloat(input.step) || 1;
      if (fine) st /= 10;
      let v = parseFloat(input.value);
      if (!Number.isFinite(v)) v = base ? base() : 0;
      v += n * st;
      const min = parseFloat(input.min);
      if (Number.isFinite(min)) v = Math.max(min, v);
      input.value = +v.toFixed(Math.min(7, decimals(st) + 1));
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    onChange?.();
  };

  let offset = 0;
  const spin = dx => {
    offset += dx;
    ridges.style.transform = `translateX(${(((offset % PITCH) + PITCH) % PITCH) - PITCH}px)`;
  };

  let drag = null; // { x, t, acc }
  el.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, t: performance.now(), acc: 0 };
    el.setPointerCapture(e.pointerId);
    el.classList.add("drag");
    e.preventDefault();
    el.focus({ preventScroll: true });
  });
  el.addEventListener("pointermove", e => {
    if (!drag) return;
    const now = performance.now(), dx = e.clientX - drag.x;
    const speed = Math.abs(dx) / Math.max(1, now - drag.t); // px/ms
    const mult = e.shiftKey ? 1 : speed > 2.5 ? 5 : speed > 1 ? 2 : 1;
    drag.x = e.clientX; drag.t = now; drag.acc += dx;
    spin(dx);
    while (Math.abs(drag.acc) >= PITCH) {
      const dir = Math.sign(drag.acc);
      drag.acc -= dir * PITCH;
      change(dir * mult, e.shiftKey);
    }
  });
  const end = () => { drag = null; el.classList.remove("drag"); };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);

  el.addEventListener("wheel", e => {
    e.preventDefault();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
    if (d) { spin(Math.sign(d) * 4); change(Math.sign(d), e.shiftKey); }
  }, { passive: false });

  const KEYS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
  el.addEventListener("keydown", e => {
    const n = KEYS[e.key];
    if (n) { e.preventDefault(); spin(n * 3); change(n, e.shiftKey); }
  });
  return el;
}
