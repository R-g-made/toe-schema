'use strict';
/*
 * Схема ТОЭ — простой редактор электрических схем.
 * Без библиотек: чистый SVG + свой мини-ZIP для .docx.
 *
 * Масштаб: 1 мм = 4 px, шаг сетки 5 мм = 20 px. Размеры обозначений взяты
 * из ГОСТов ЕСКД (резистор 10×4 мм, прибор/источник — круг Ø10 мм и т.д.),
 * поэтому при экспорте в Word схема вставляется в натуральную величину.
 */

const G = 20;            // шаг сетки, px (5 мм)
const MM = 4;            // px в 1 мм
const HALF = 40;         // половина длины двухполюсника (выводы через 20 мм)
const PNG_SCALE = 3;     // 12 px/мм ≈ 305 dpi
const FONT = 'Arial, Helvetica, sans-serif';
const ROOT = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"';
const STORE = 'toe-schema-v1';

const $ = s => document.querySelector(s);
const f2 = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const snapG = (v, g = G) => Math.round(v / g) * g;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* поворот точки на r×90° по часовой (как rotate() в SVG) */
function rot([x, y], r) {
  switch (r & 3) {
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
    default: return [x, y];
  }
}

/* закрашенный наконечник стрелки: острие (tx,ty), направление (dx,dy) */
function head(tx, ty, dx, dy, L = 10, W = 3.5) {
  const n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, bx = tx - ux * L, by = ty - uy * L;
  return `<polygon points="${f2(tx)},${f2(ty)} ${f2(bx - uy * W)},${f2(by + ux * W)} ${f2(bx + uy * W)},${f2(by - ux * W)}" fill="currentColor" stroke="none"/>`;
}
/* то, что не должно поворачиваться вместе с элементом (буквы в приборах, «~») */
const upright = (e, inner) => `<g transform="rotate(${-(e.r & 3) * 90})">${inner}</g>`;
const letter = (e, ch) => upright(e, `<text y="7" font-family="${FONT}" font-size="20" text-anchor="middle" fill="currentColor" stroke="none">${ch}</text>`);

/* ======================================================================
   Условные графические обозначения (локальные координаты, центр в 0,0,
   выводы двухполюсника в (−40,0) и (40,0))
   ====================================================================== */
const LEADS = '<path d="M-40 0H-20M20 0H40"/>';
const BODY = '<rect x="-20" y="-8" width="40" height="16"/>';
const CIRC = '<circle r="20"/>';
const T2 = [[-HALF, 0], [HALF, 0]];
const BOX_CIRC = [-40, -20, 80, 40];

const DEFS = {
  R: {
    name: 'Резистор', gost: 'ГОСТ 2.728-74', p: 'R', sub: 1, cut: 1, box: [-40, -8, 80, 16], la: [0, -14],
    draw: () => LEADS + BODY,
  },
  RV: {
    name: 'Перем. резистор', full: 'Резистор переменный', gost: 'ГОСТ 2.728-74', p: 'R', sub: 1, cut: 1,
    box: [-40, -18, 80, 36], la: [0, -22],
    draw: () => LEADS + BODY + '<path d="M-16 16L12 -12"/>' + head(18, -18, 1, -1),
  },
  C: {
    name: 'Конденсатор', gost: 'ГОСТ 2.728-74', p: 'C', sub: 1, cut: 1, box: [-40, -16, 80, 32], la: [0, -22],
    draw: () => '<path d="M-40 0H-4M4 0H40M-4 -16V16M4 -16V16"/>',
  },
  L: {
    name: 'Катушка', full: 'Катушка индуктивности', gost: 'ГОСТ 2.723-68', p: 'L', sub: 1, cut: 1,
    box: [-40, -8, 80, 10], la: [0, -13],
    draw: () => '<path d="M-40 0H-24a6 6 0 0 1 12 0a6 6 0 0 1 12 0a6 6 0 0 1 12 0a6 6 0 0 1 12 0H40" stroke-linejoin="round"/>',
  },
  VD: {
    name: 'Диод', gost: 'ГОСТ 2.730-73', p: 'VD', cut: 1, box: [-40, -11, 80, 22], la: [0, -17],
    draw: () => '<path d="M-40 0H40M10 -11V11"/><path d="M-9 -11V11L10 0Z"/>',
  },
  EL: {
    name: 'Лампа', full: 'Лампа накаливания', gost: 'ГОСТ 2.732-68', p: 'EL', cut: 1, box: BOX_CIRC, la: [0, -26],
    draw: () => LEADS + CIRC + '<path d="M-14.1 -14.1L14.1 14.1M-14.1 14.1L14.1 -14.1" stroke-linecap="butt"/>',
  },

  E: {
    name: 'Источник ЭДС', gost: 'ГОСТ 2.721-74', p: 'E', sub: 1, cut: 1, box: BOX_CIRC, la: [0, -26],
    draw: () => '<path d="M-40 0H10M20 0H40"/>' + CIRC + head(19, 0, 1, 0, 12, 5),
  },
  J: {
    name: 'Источник тока', gost: 'ГОСТ 2.721-74', p: 'J', sub: 1, cut: 1, box: BOX_CIRC, la: [0, -26],
    draw: () => '<path d="M-40 0H10M20 0H40"/>' + CIRC + head(19, 0, 1, 0, 10, 5) + head(10, 0, 1, 0, 10, 5),
  },
  AC: {
    name: 'Источник ~', full: 'Источник переменного напряжения', gost: 'ГОСТ 2.721-74', p: 'E', sub: 1, cut: 1,
    box: BOX_CIRC, la: [0, -26],
    draw: e => LEADS + CIRC + upright(e, '<path d="M-11 0c3-11 8-11 11 0s8 11 11 0" stroke-linecap="round"/>'),
  },
  GB: {
    name: 'Батарея', full: 'Элемент гальванический / аккумулятор', gost: 'ГОСТ 2.768-90', p: 'E', sub: 1, cut: 1,
    box: [-40, -16, 80, 32], la: [0, -22],
    draw: () => '<path d="M-40 0H-4M4 0H40M-4 -16V16"/><path d="M4 -8V8" stroke-width="5" stroke-linecap="butt"/>',
  },

  A: {
    name: 'Амперметр', gost: 'ГОСТ 2.729-68', p: '', cut: 1, box: BOX_CIRC, la: [0, -26],
    draw: e => LEADS + CIRC + letter(e, 'A'),
  },
  V: {
    name: 'Вольтметр', gost: 'ГОСТ 2.729-68', p: '', cut: 1, box: BOX_CIRC, la: [0, -26],
    draw: e => LEADS + CIRC + letter(e, 'V'),
  },
  W: {
    name: 'Ваттметр', gost: 'ГОСТ 2.729-68', p: '', cut: 1, box: [-40, -20, 80, 60], la: [0, -26],
    terms: [[-HALF, 0], [HALF, 0], [0, HALF]], ivb: '-46 -24 92 68',
    draw: e => LEADS + '<path d="M0 20V40"/>' + CIRC + letter(e, 'W'),
  },
  SA: {
    name: 'Ключ', full: 'Ключ (выключатель)', gost: 'ГОСТ 2.755-87', p: 'K', sub: 1, cut: 1,
    box: [-40, -20, 80, 22], la: [0, -26],
    draw: () => '<path d="M-40 0H-20L14.6 -20M20 0H40"/>',
  },
  FU: {
    name: 'Предохранитель', gost: 'ГОСТ 2.727-68', p: 'FU', cut: 1, box: [-40, -8, 80, 16], la: [0, -14],
    draw: () => '<path d="M-40 0H40"/>' + BODY,
  },
  GND: {
    name: 'Заземление', gost: 'ГОСТ 2.721-74', p: '', terms: [[0, 0]], box: [-12, 0, 24, 32], la: [18, 22], lrot: 1,
    ivb: '-46 -10 92 52',
    draw: () => '<path d="M0 0V20M-12 20H12M-8 26H8M-4 32H4"/>',
  },

  I: {
    name: 'Ток I', full: 'Стрелка тока на проводе', p: 'I', sub: 1, wire: 1, pad: G, terms: [],
    box: [-9, -7, 18, 14], la: [0, -11],
    draw: () => head(8, 0, 1, 0, 16, 5.5),
    icon: () => '<path d="M-40 0H40"/>' + head(8, 0, 1, 0, 16, 5.5),
  },
  U: {
    name: 'Напряжение U', full: 'Стрелка напряжения (рядом с элементом)', p: 'U', sub: 1, wire: 1, pad: G, terms: [],
    lrot: 1, la: [0, 36],
    box: e => e.lf ? [-26, -34, 52, 12] : [-26, 22, 52, 12],
    draw: e => { const y = e.lf ? -28 : 28; return `<path d="M-24 ${y}H14"/>` + head(26, y, 1, 0, 12, 4.5); },
    icon: () => LEADS + BODY + '<path d="M-24 22H14"/>' + head(26, 22, 1, 0, 12, 4.5), ivb: '-46 -16 92 52',
  },
  N: {
    name: 'Узел', full: 'Узел (точка) с подписью', p: '#', wire: 1, pad: 0, terms: [], norot: 1, corner: 1,
    box: [-6, -6, 12, 12], la: [7, -7],
    draw: () => '<circle r="3.5" fill="currentColor" stroke="none"/>',
    icon: () => '<path d="M-40 0H40M0 0V24"/><circle r="4.5" fill="currentColor" stroke="none"/>',
  },
  X: {
    name: 'Зажим', full: 'Зажим (вход / выход)', gost: 'ГОСТ 2.721-74', p: '#num', wire: 1, pad: 0, norot: 1, grab: 1,
    terms: [[0, 0]], box: [-6, -6, 12, 12], la: [0, -10],
    draw: () => '<circle r="4.5" fill="#fff"/>',
    icon: () => '<path d="M4.5 -12H40M4.5 12H40"/><circle cy="-12" r="4.5" fill="#fff"/><circle cy="12" r="4.5" fill="#fff"/>',
  },
  T: {
    name: 'Текст', p: '', def: 'Текст', terms: [], norot: 1, la: [0, 0], snap: G / 2,
    box: e => { const w = Math.max(24, textW(e.label)); return [-w / 2 - 4, -13, w + 8, 24]; },
    draw: () => '',
    icon: () => `<text y="9" font-family="${FONT}" font-style="italic" font-size="26" text-anchor="middle" fill="currentColor" stroke="none">Aa</text>`,
  },
};

const GROUPS = [
  ['Элементы цепи', ['R', 'RV', 'C', 'L', 'VD', 'EL']],
  ['Источники', ['E', 'J', 'AC', 'GB']],
  ['Приборы и коммутация', ['A', 'V', 'W', 'SA', 'FU', 'GND']],
  ['Разметка', ['X', 'I', 'U', 'N', 'T']],
];

const boxOf = e => { const b = DEFS[e.t].box; return typeof b === 'function' ? b(e) : b; };
const termsOf = e => (DEFS[e.t].terms || T2).map(t => { const [x, y] = rot(t, e.r); return [e.x + x, e.y + y]; });
const textW = s => String(s || '').replace(/_\{?|\}/g, '').length * 8.6;

/* подпись: «R_1» → R с индексом 1, «U_{ab}» → U с индексом ab */
function rich(s) {
  let out = '', shifted = false, last = 0, m;
  const re = /_\{([^}]*)\}|_([0-9A-Za-zА-Яа-яЁё]+)/g;
  const plain = t => {
    if (!t) return '';
    const r = shifted ? `<tspan dy="-4">${esc(t)}</tspan>` : esc(t);
    shifted = false;
    return r;
  };
  while ((m = re.exec(s))) {
    out += plain(s.slice(last, m.index));
    out += `<tspan dy="${shifted ? 0 : 4}" font-size="12">${esc(m[1] ?? m[2])}</tspan>`;
    shifted = true;
    last = re.lastIndex;
  }
  return out + plain(s.slice(last));
}

/* ======================================================================
   Состояние
   ====================================================================== */
let state = { els: [], wires: [], nodots: [], nid: 1 };
let V = { x: 60, y: 60, k: 1 };          // вид: сдвиг и масштаб
let sel = new Set();                      // 'e5' элемент, 'w7' провод, 'n100,200' узел
let tool = 'select';                      // select | pen | text | hand
let act = null;                           // текущее действие мыши
let pre = null;                           // снимок до действия (для отмены)
let draft = null;                         // рисуемый провод (path d)
let hlWire = null;                        // подсвеченный провод при «примагничивании»
let pen = null;                           // { pts, cur } — инструмент «Контур»
let marquee = null;                       // рамка выделения
let past = [], future = [];
let spaceDown = false;

const snap = () => JSON.stringify({ els: state.els.filter(e => !e.hidden), wires: state.wires, nodots: state.nodots, nid: state.nid });
const byId = id => state.els.find(e => e.id === id);
const selEls = () => state.els.filter(e => sel.has('e' + e.id));
const selWires = () => state.wires.filter(w => sel.has('w' + w.id));
const selNodes = () => [...sel].filter(k => k[0] === 'n').map(k => k.slice(1));
const selEl = () => { const a = selEls(); return a.length === 1 && sel.size === 1 ? a[0] : null; };
const tog = k => (sel.has(k) ? sel.delete(k) : sel.add(k));
function setSel(keys) { sel = new Set(keys); render(); }

function persist() {
  try { localStorage.setItem(STORE, snap()); } catch { /* приватный режим и т.п. */ }
}
function pushHist(prev) {
  if (prev == null || prev === snap()) return;
  past.push(prev);
  if (past.length > 200) past.shift();
  future = [];
  persist();
}
const within = (w, g) => {
  const hz = w.y1 === w.y2;
  if (hz !== (g.y1 === g.y2)) return false;
  return hz
    ? w.y1 === g.y1 && Math.min(w.x1, w.x2) >= Math.min(g.x1, g.x2) && Math.max(w.x1, w.x2) <= Math.max(g.x1, g.x2)
    : w.x1 === g.x1 && Math.min(w.y1, w.y2) >= Math.min(g.y1, g.y2) && Math.max(w.y1, w.y2) <= Math.max(g.y1, g.y2);
};
function currentJunctions() {
  const els = state.els.filter(e => !e.hidden);
  return new Set(junctions(wirePieces(els), els).map(p => p.join(',')));
}
function commit(prev) {
  const selGeo = selWires().map(w => ({ ...w }));
  normalize();
  for (const g of selGeo) for (const w of state.wires) if (within(w, g)) sel.add('w' + w.id);
  const j = currentJunctions();
  state.nodots = state.nodots.filter(k => j.has(k));
  for (const k of [...sel]) {
    const ok = k[0] === 'e' ? byId(+k.slice(1)) : k[0] === 'w' ? state.wires.some(w => w.id === +k.slice(1)) : j.has(k.slice(1));
    if (!ok) sel.delete(k);
  }
  pushHist(prev);
  render();
}
function load(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  state = { els: d.els || [], wires: d.wires || [], nodots: d.nodots || [], nid: d.nid || 1 };
  sel = new Set();
  pen = null; draft = null;
  render();
}
function undo() {
  if (!past.length) return;
  future.push(snap());
  load(past.pop());
  persist();
}
function redo() {
  if (!future.length) return;
  past.push(snap());
  load(future.pop());
  persist();
}

function nextLabel(t) {
  const d = DEFS[t];
  if (d.def) return d.def;
  if (!d.p) return '';
  if (d.p === '#num') {               // зажимы: 1, 2, 3…
    let n = 1;
    while (state.els.some(e => e.t === 'X' && e.label === String(n))) n++;
    return String(n);
  }
  if (d.p === '#') {
    for (const ch of 'abcdefghkmnpqrs') if (!state.els.some(e => e.t === 'N' && e.label === ch)) return ch;
    return '';
  }
  const re = new RegExp('^' + d.p + '_?\\{?(\\d+)\\}?$');
  let n = 0;
  for (const e of state.els) {
    const m = re.exec(e.label || '');
    if (m) n = Math.max(n, +m[1]);
  }
  return d.p + (d.sub ? '_' : '') + (n + 1);
}

function newEl(t) {
  const e = { id: state.nid++, t, x: 0, y: 0, r: 0, lf: false, label: nextLabel(t) };
  state.els.push(e);
  return e;
}


/* ======================================================================
   Провода: слияние соосных отрезков и разбиение в точках подключения.
   Структура проводов всегда однозначно определяется геометрией.
   ====================================================================== */
function normalize() {
  const groups = new Map();
  for (const w of state.wires) {
    if (w.x1 === w.x2 && w.y1 === w.y2) continue;
    const hz = w.y1 === w.y2;
    const c = hz ? w.y1 : w.x1;
    const s = hz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
    const t = hz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
    const dash = w.dash ? 1 : 0;
    const key = (hz ? 'h' : 'v') + c + (dash ? 'd' : '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ hz, c, s, t, dash });
  }
  const runs = [];
  for (const arr of groups.values()) {
    arr.sort((a, b) => a.s - b.s);
    let cur = null;
    for (const it of arr) {
      if (cur && it.s <= cur.t) cur.t = Math.max(cur.t, it.t);
      else { if (cur) runs.push(cur); cur = { ...it }; }
    }
    if (cur) runs.push(cur);
  }
  // точки разбиения: концы проводов и выводы элементов
  const pts = [];
  for (const r of runs) pts.push(r.hz ? [r.s, r.c] : [r.c, r.s], r.hz ? [r.t, r.c] : [r.c, r.t]);
  for (const e of state.els) if (!e.hidden) pts.push(...termsOf(e));

  const old = new Map(state.wires.map(w => [`${w.x1},${w.y1},${w.x2},${w.y2}`, w.id]));
  const out = [];
  for (const r of runs) {
    const cuts = [r.s, r.t];
    for (const [x, y] of pts) {
      const a = r.hz ? x : y, b = r.hz ? y : x;
      if (b === r.c && a > r.s && a < r.t) cuts.push(a);
    }
    const u = [...new Set(cuts)].sort((a, b) => a - b);
    for (let i = 0; i + 1 < u.length; i++) {
      const w = r.hz ? { x1: u[i], y1: r.c, x2: u[i + 1], y2: r.c } : { x1: r.c, y1: u[i], x2: r.c, y2: u[i + 1] };
      if (r.dash) w.dash = 1;
      out.push(w);
    }
  }
  out.sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1 || a.y2 - b.y2 || a.x2 - b.x2);
  state.wires = out.map(w => ({ id: old.get(`${w.x1},${w.y1},${w.x2},${w.y2}`) ?? state.nid++, ...w }));
}

/* видимые куски проводов: из провода вырезается участок под элементом */
function wirePieces(els) {
  const cutters = els.filter(e => DEFS[e.t].cut);
  const out = [];
  for (const w of state.wires) {
    const hz = w.y1 === w.y2;
    const c = hz ? w.y1 : w.x1;
    let segs = [[hz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), hz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2)]];
    for (const e of cutters) {
      if (((e.r & 1) === 0) !== hz || (hz ? e.y : e.x) !== c) continue;
      const m = hz ? e.x : e.y, lo = m - HALF, hi = m + HALF;
      segs = segs.flatMap(([s, t]) => {
        if (hi <= s || lo >= t) return [[s, t]];
        const r = [];
        if (lo > s) r.push([s, lo]);
        if (hi < t) r.push([hi, t]);
        return r;
      });
    }
    for (const [s, t] of segs) out.push({ w: w.id, hz, c, s, t });
  }
  return out;
}

/* точки соединения: там, где сходится 3+ проводника */
function junctions(pieces, els) {
  const deg = new Map();
  const add = (x, y) => { const k = x + ',' + y; deg.set(k, (deg.get(k) || 0) + 1); };
  for (const p of pieces) {
    if (p.hz) { add(p.s, p.c); add(p.t, p.c); } else { add(p.c, p.s); add(p.c, p.t); }
  }
  for (const e of els) for (const [x, y] of termsOf(e)) add(x, y);
  const dots = [];
  for (const [k, n0] of deg) {
    const [x, y] = k.split(',').map(Number);
    let n = n0;
    for (const p of pieces) {
      if (p.hz ? (y === p.c && x > p.s && x < p.t) : (x === p.c && y > p.s && y < p.t)) n += 2;
    }
    if (n >= 3 && !els.some(e => e.t === 'X' && e.x === x && e.y === y)) dots.push([x, y]);
  }
  return dots;
}

/* «примагничивание» элемента к ближайшему проводу */
function snapToWire(cx, cy, d) {
  let best = null, bd = 14 / Math.min(V.k, 1);
  for (const w of state.wires) {
    const hz = w.y1 === w.y2;
    const a = hz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
    const b = hz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
    const along = hz ? cx : cy, perp = Math.abs(hz ? cy - w.y1 : cx - w.x1);
    if (along < a - 4 || along > b + 4 || perp >= bd) continue;
    bd = perp;
    best = { hz, c: hz ? w.y1 : w.x1, along, id: w.id };
  }
  if (!best) return null;
  // соосные провода на той же линии склеиваем в непрерывные участки
  const iv = state.wires
    .filter(w => (w.y1 === w.y2) === best.hz && (best.hz ? w.y1 : w.x1) === best.c)
    .map(w => best.hz ? [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)] : [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)])
    .sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const [s, t] of iv) {
    const m = merged[merged.length - 1];
    if (m && s <= m[1]) m[1] = Math.max(m[1], t); else merged.push([s, t]);
  }
  const seg = merged.find(([s, t]) => best.along >= s - 4 && best.along <= t + 4);
  if (!seg) return null;
  const pad = d.cut ? HALF : (d.pad || 0);
  const lo = seg[0] + pad, hi = seg[1] - pad;
  if (lo > hi) return null;                // провод короче элемента
  const m = clamp(snapG(best.along), lo, hi);
  return { x: best.hz ? m : best.c, y: best.hz ? best.c : m, hz: best.hz, id: best.id };
}

function placeEl(e, cx, cy) {
  const d = DEFS[e.t];
  hlWire = null;
  if (d.cut || d.wire) {
    const s = snapToWire(cx, cy, d);
    if (s) {
      e.x = s.x; e.y = s.y;
      if (!d.norot) {
        if (s.hz && (e.r & 1)) e.r = (e.r + 3) & 3;
        if (!s.hz && !(e.r & 1)) e.r = (e.r + 1) & 3;
      }
      hlWire = s.id;
      return;
    }
  }
  const g = d.snap || G;
  e.x = snapG(cx, g);
  e.y = snapG(cy, g);
}

function termAt(p) {
  const r = 9 / V.k;
  for (const e of state.els) {
    if (e.hidden || DEFS[e.t].grab) continue;     // зажим тянется целиком, а не проводом
    for (const [x, y] of termsOf(e)) if (Math.hypot(p.x - x, p.y - y) < r) return { x, y };
  }
  return null;
}

function lPath(a, b) {
  if (a.x === b.x || a.y === b.y) return [a, b];
  const hFirst = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  return [a, hFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b];
}

function addWires(pts) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.x !== b.x || a.y !== b.y) state.wires.push({ id: state.nid++, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
}

/* ======================================================================
   Отрисовка
   ====================================================================== */
function labelSVG(e) {
  const d = DEFS[e.t];
  if (!e.label) return '';
  let [ax, ay] = d.la;
  if (e.lf && !(d.la[0] === 0 && d.la[1] === 0)) ay = -ay;
  let x, y, anchor;
  if (d.corner) {
    anchor = 'start'; x = e.x + ax; y = e.y + ay + (ay > 0 ? 12 : 0);
  } else {
    [ax, ay] = rot([ax, ay], d.lrot ? e.r : e.r & 1);
    if (!ax && !ay) { anchor = 'middle'; x = e.x; y = e.y + 6; }
    else if (Math.abs(ay) >= Math.abs(ax)) { anchor = 'middle'; x = e.x + ax; y = e.y + ay + (ay > 0 ? 12 : 0); }
    else { anchor = ax > 0 ? 'start' : 'end'; x = e.x + ax; y = e.y + ay + 6; }
  }
  return `<text x="${f2(x)}" y="${f2(y)}" text-anchor="${anchor}" font-family="${FONT}" font-size="16" font-style="italic" fill="currentColor" stroke="none">${rich(e.label)}</text>`;
}

function elSVG(e, live) {
  const d = DEFS[e.t];
  const r = d.norot ? 0 : e.r & 3;
  let s = `<g transform="translate(${e.x} ${e.y})${r ? ` rotate(${r * 90})` : ''}">` + d.draw(e);
  if (live) {
    const [x, y, w, h] = boxOf(e);
    let [bx, by, bw, bh] = [x, y, w, h];
    if (d.cut) { bx = -30; bw = 60; }          // выводы свободны — с них тянется провод
    if (bh < 20) { by -= (20 - bh) / 2; bh = 20; }
    s += `<rect class="hit" x="${bx}" y="${by}" width="${bw}" height="${bh}"/>` +
      `<rect class="hov" x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}"/>`;
  }
  s += '</g>' + labelSVG(e);
  return live ? `<g class="el${sel.has('e' + e.id) ? ' sel' : ''}" data-e="${e.id}">${s}</g>` : s;
}

const DASH = ' stroke-dasharray="12 6" stroke-linecap="butt"';   // штриховая по ГОСТ 2.303: штрих 3 мм, просвет 1,5 мм

function sceneSVG(live) {
  const els = state.els.filter(e => !e.hidden);
  const pieces = wirePieces(els);
  const byWire = new Map();
  for (const p of pieces) {
    const d = p.hz ? `M${p.s} ${p.c}H${p.t}` : `M${p.c} ${p.s}V${p.t}`;
    byWire.set(p.w, (byWire.get(p.w) || '') + d);
  }
  let s = '';
  for (const w of state.wires) {
    const d = byWire.get(w.id);
    const path = d ? `<path d="${d}"${w.dash ? DASH : ''}/>` : '';
    if (!live) { s += path; continue; }
    const cls = sel.has('w' + w.id) ? ' sel' : hlWire === w.id ? ' hl' : '';
    s += `<g class="wire${cls}" data-w="${w.id}"><path class="whit" d="M${w.x1} ${w.y1}L${w.x2} ${w.y2}"/>${path}</g>`;
  }
  for (const e of els) s += elSVG(e, live);
  const off = new Set(state.nodots);
  for (const [x, y] of junctions(pieces, els)) {
    const k = x + ',' + y;
    const dot = `<circle class="j" cx="${x}" cy="${y}" r="3" fill="currentColor" stroke="none"/>`;
    if (!live) { if (!off.has(k)) s += dot; continue; }
    s += `<g class="node${sel.has('n' + k) ? ' sel' : ''}" data-n="${k}">` +
      (off.has(k) ? `<circle class="jghost" cx="${x}" cy="${y}" r="3"/>` : dot) +
      `<circle class="nhit" cx="${x}" cy="${y}" r="7"/></g>`;
  }
  if (live) s += penSVG() + (draft ? `<path class="draft" d="${draft}"/>` : '');
  return s;
}

function penSVG() {
  if (!pen) return '';
  const last = pen.pts[pen.pts.length - 1];
  const pts = pen.cur ? [...pen.pts, ...lPath(last, pen.cur).slice(1)] : pen.pts;
  let s = pts.length > 1 ? `<path class="draft" d="${pathD(pts)}"/>` : '';
  const closing = pen.cur && pen.pts.length > 2 && samePt(pen.cur, pen.pts[0]);
  s += `<circle class="pclose${closing ? ' on' : ''}" cx="${pen.pts[0].x}" cy="${pen.pts[0].y}" r="${9 / V.k}"/>`;
  const h = 3.5 / V.k;
  for (const p of pen.pts) s += `<rect class="pv" x="${p.x - h}" y="${p.y - h}" width="${2 * h}" height="${2 * h}"/>`;
  return s;
}

const svg = $('#canvas'), scene = $('#scene'), view = $('#view'), stage = $('#stage'), measure = $('#measure');
const leftP = $('#left'), rightP = $('#right'), propsBody = $('#props'), badge = $('#badge');
let raf = 0;

function render() { if (!raf) raf = requestAnimationFrame(draw); }
function draw() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  const vx = Math.round(V.x), vy = Math.round(V.y);
  view.setAttribute('transform', `translate(${vx} ${vy}) scale(${V.k})`);
  scene.innerHTML = sceneSVG(true);
  drawOverlay();
  const m = G * V.k, M = m * 5, mi = m < 7 ? M : m;
  stage.style.backgroundSize = `${M}px ${M}px,${M}px ${M}px,${mi}px ${mi}px,${mi}px ${mi}px`;
  stage.style.backgroundPosition = Array(4).fill(`${vx - 0.5}px ${vy - 0.5}px`).join(',');
  $('#zVal').textContent = Math.round(V.k * 100) + '%';
  $('#undoBtn').disabled = !past.length;
  $('#redoBtn').disabled = !future.length;
  document.body.dataset.tool = spaceDown ? 'hand' : tool;
  updateProps();
}

/* рамка выделения в стиле Figma + синяя плашка с названием */
function drawOverlay() {
  let h = '';
  if (marquee) {
    const x = Math.min(marquee.a.x, marquee.b.x), y = Math.min(marquee.a.y, marquee.b.y);
    h += `<rect class="marq" x="${x}" y="${y}" width="${Math.abs(marquee.b.x - marquee.a.x)}" height="${Math.abs(marquee.b.y - marquee.a.y)}"/>`;
  }
  const nodes = scene.querySelectorAll('.el.sel, .wire.sel, .node.sel');
  if (!nodes.length || (act && act.type === 'wire')) {
    badge.hidden = true;
    if (h) scene.insertAdjacentHTML('beforeend', h);
    return;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    const b = n.getBBox();
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
  }
  const pad = 3 / V.k, hs = 3.5 / V.k;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  h += `<g class="ovl"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>` +
    [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => `<rect class="hdl" x="${x - hs}" y="${y - hs}" width="${2 * hs}" height="${2 * hs}"/>`).join('') + '</g>';
  scene.insertAdjacentHTML('beforeend', h);
  badge.textContent = badgeText();
  badge.hidden = false;
  badge.style.left = V.x + (x0 + x1) / 2 * V.k + 'px';
  badge.style.top = V.y + y1 * V.k + 8 + 'px';
}

const wireLen = w => (Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1)) / MM;
function badgeText() {
  const els = selEls(), ws = selWires(), ns = selNodes();
  const n = els.length + ws.length + ns.length;
  if (n > 1) return 'Выделено: ' + n;
  if (els.length) { const d = DEFS[els[0].t]; return d.full || d.name; }
  if (ws.length) return (ws[0].dash ? 'Пунктир ' : 'Провод ') + wireLen(ws[0]) + ' мм';
  return state.nodots.includes(ns[0]) ? 'Узел без точки' : 'Узел';
}

/* ======================================================================
   Правая панель: свойства выделенного
   ====================================================================== */
const IC = {
  rot: '<svg viewBox="0 0 20 20"><path d="M15.5 8A6 6 0 1 0 16 12M16 3.5V8h-4.5"/></svg>',
  flip: '<svg viewBox="0 0 20 20"><path d="M3 7h13M12.5 3.5 16 7l-3.5 3.5M17 13H4M7.5 9.5 4 13l3.5 3.5"/></svg>',
  lflip: '<svg viewBox="0 0 20 20"><path d="M10 2.5v15M6.5 6 10 2.5 13.5 6M6.5 14l3.5 3.5 3.5-3.5"/></svg>',
  del: '<svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6"/></svg>',
  solid: '<svg viewBox="0 0 20 20"><path d="M3 10h14"/></svg>',
  dash: '<svg viewBox="0 0 20 20"><path d="M3 10h3M8.5 10h3M14 10h3"/></svg>',
  branch: '<svg viewBox="0 0 20 20"><path d="M4 15V5h12v10"/><circle cx="4" cy="15" r="1.5"/><circle cx="16" cy="15" r="1.5"/></svg>',
  close: '<svg viewBox="0 0 20 20"><path d="M9 16H4V4h12v12h-3"/></svg>',
};
const HELP_HTML = `<section><div class="st">Как работать</div><ul class="how">
<li>Перетащите элемент слева на сетку или прямо на провод: он встанет в разрыв.</li>
<li>Провод рисуется протягиванием мыши по сетке или от вывода элемента.</li>
<li>Инструмент <b>Контур</b> (P): кликайте по точкам, клик в первую точку замыкает контур.</li>
<li>Двойной клик по проводу выделяет участок между узлами, его можно сделать пунктиром.</li>
<li>Лишнюю точку узла выделите кликом и нажмите <b>Del</b>.</li>
</ul></section>
<section><div class="st">Клавиши</div><dl class="keys">
<dt>Выбор, контур, текст, рука</dt><dd><kbd>V</kbd><kbd>P</kbd><kbd>T</kbd><kbd>H</kbd></dd>
<dt>Повернуть, развернуть</dt><dd><kbd>R</kbd><kbd>F</kbd></dd>
<dt>Подпись на другую сторону</dt><dd><kbd>L</kbd></dd>
<dt>Добавить к выделению</dt><dd><kbd>Shift</kbd> клик</dd>
<dt>Выделить рамкой</dt><dd><kbd>Shift</kbd> тянуть</dd>
<dt>Отменить, повторить</dt><dd><kbd>Ctrl Z</kbd><kbd>Ctrl Y</kbd></dd>
<dt>Сдвиг холста</dt><dd><kbd>Пробел</kbd> или ПКМ</dd>
<dt>Вписать схему</dt><dd><kbd>0</kbd></dd>
</dl></section>`;

let propsSig = '';
function updateProps() {
  const els = selEls(), ws = selWires(), ns = selNodes();
  const sig = [...sel].join() + '|' + els.map(e => `${e.r}${e.lf}`).join() + '|' + ws.map(w => w.dash ? 1 : 0).join('') +
    '|' + ns.map(k => (state.nodots.includes(k) ? 1 : 0)).join('');
  if (sig === propsSig || propsBody.contains(document.activeElement)) return;
  propsSig = sig;
  propsBody.innerHTML = propsHTML(els, ws, ns);
}

function propsHTML(els, ws, ns) {
  if (!els.length && !ws.length && !ns.length) return HELP_HTML;
  let h = '';
  if (els.length === 1 && sel.size === 1) {
    const e = els[0], d = DEFS[e.t];
    const ph = d.p && d.p !== '#' ? d.p + (d.sub ? '_1' : '1') : 'Текст';
    h += `<section><div class="st">${esc(d.full || d.name)}</div>${d.gost ? `<p class="meta">${d.gost}</p>` : ''}` +
      `<label class="fld"><span>Обозначение</span><input id="pLabel" class="inp" value="${esc(e.label || '')}" placeholder="${ph}" spellcheck="false" autocomplete="off"></label>` +
      `<p class="tip"><b>R_1</b> → R₁, <b>U_{ab}</b> → U<sub>ab</sub></p></section>`;
    if (e.t !== 'T') {
      h += `<section><div class="st">Положение</div>${d.norot ? '' : `<p class="meta">Поворот ${(e.r & 3) * 90}°</p>`}<div class="btnrow">` +
        (d.norot ? '' : `<button class="ib" data-a="rot" title="Повернуть на 90° (R)">${IC.rot}Повернуть</button>` +
          `<button class="ib" data-a="flip" title="Сменить направление (F)">${IC.flip}Развернуть</button>`) +
        `<button class="ib" data-a="lflip" title="Подпись на другую сторону (L)">${IC.lflip}Подпись</button></div></section>`;
    }
  } else if (els.length) {
    h += `<section><div class="st">Элементы: ${els.length}</div><div class="btnrow">` +
      `<button class="ib" data-a="rot">${IC.rot}Повернуть</button><button class="ib" data-a="flip">${IC.flip}Развернуть</button></div></section>`;
  }
  if (ws.length) {
    const all = ws.every(w => w.dash), none = ws.every(w => !w.dash);
    const len = ws.reduce((a, w) => a + wireLen(w), 0);
    h += `<section><div class="st">${ws.length === 1 ? 'Провод' : 'Провода: ' + ws.length}</div><p class="meta">Длина ${len} мм</p>` +
      `<div class="seg" role="group" aria-label="Тип линии"><button data-a="solid" class="${none ? 'on' : ''}">${IC.solid}Сплошная</button>` +
      `<button data-a="dash" class="${all ? 'on' : ''}">${IC.dash}Пунктир</button></div>` +
      `<div class="btnrow"><button class="ib" data-a="branch" title="То же делает двойной клик по проводу">${IC.branch}Весь участок</button>` +
      `<button class="ib" data-a="close" title="Соединить два свободных конца цепочки">${IC.close}Замкнуть контур</button></div></section>`;
  }
  if (ns.length) {
    const off = ns.every(k => state.nodots.includes(k));
    h += `<section><div class="st">${ns.length === 1 ? 'Узел' : 'Узлы: ' + ns.length}</div>` +
      `<p class="meta">Точка ставится сама, где сходятся 3 и более провода. Без точки соединение сохраняется.</p>` +
      `<div class="seg"><button data-a="dotOn" class="${off ? '' : 'on'}">С точкой</button><button data-a="dotOff" class="${off ? 'on' : ''}">Без точки</button></div></section>`;
  }
  h += `<section><button class="wide danger" data-a="del">${IC.del}${ns.length && !els.length && !ws.length ? 'Убрать точку' : 'Удалить'}<kbd>Del</kbd></button></section>`;
  return h;
}

let labelPre = null;
propsBody.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]');
  if (!b) return;
  ({
    rot: () => rotSel(1), flip: () => rotSel(2), lflip: flipLabel, del: delSel,
    solid: () => setDash(false), dash: () => setDash(true),
    branch: () => { selectBranch(selWires()); render(); }, close: closeChain,
    dotOn: () => setDots(true), dotOff: () => setDots(false),
  })[b.dataset.a]?.();
});
propsBody.addEventListener('focusin', ev => { if (ev.target.id === 'pLabel') labelPre = snap(); });
propsBody.addEventListener('input', ev => {
  if (ev.target.id !== 'pLabel') return;
  const e = selEl();
  if (e) { e.label = ev.target.value; render(); }
});
propsBody.addEventListener('focusout', ev => {
  if (ev.target.id !== 'pLabel') return;
  if (labelPre) pushHist(labelPre);
  labelPre = null;
  setTimeout(render, 0);
});
propsBody.addEventListener('keydown', ev => {
  if (ev.target.id === 'pLabel' && (ev.key === 'Enter' || ev.key === 'Escape')) ev.target.blur();
});

/* ======================================================================
   Граф цепи: участки между узлами и замыкание контура
   ====================================================================== */
const K = (x, y) => x + ',' + y;
function graph() {
  const edges = new Map(), adj = new Map();
  const add = (a, b, wid) => {
    const k = a < b ? a + '|' + b : b + '|' + a;
    let ed = edges.get(k);
    if (!ed) {
      ed = { a, b, wids: [] };
      edges.set(k, ed);
      for (const p of [a, b]) { if (!adj.has(p)) adj.set(p, new Set()); adj.get(p).add(k); }
    }
    if (wid != null) ed.wids.push(wid);
    return k;
  };
  for (const w of state.wires) add(K(w.x1, w.y1), K(w.x2, w.y2), w.id);
  for (const e of state.els) {
    if (e.hidden) continue;
    const ts = termsOf(e), cut = DEFS[e.t].cut;
    if (cut) add(K(...ts[0]), K(...ts[1]));
    ts.forEach((t, i) => { if (!cut || i > 1) add(K(...t), 'x' + e.id + '_' + i); });   // прочие выводы — «тупики»
  }
  return { edges, adj, add };
}
const edgeKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

function selectBranch(ws) {
  const { edges, adj } = graph();
  const stack = ws.map(w => edgeKey(K(w.x1, w.y1), K(w.x2, w.y2))), seen = new Set();
  const keys = new Set([...sel].filter(k => k[0] !== 'w'));
  while (stack.length) {
    const k = stack.pop();
    if (seen.has(k) || !edges.has(k)) continue;
    seen.add(k);
    const ed = edges.get(k);
    for (const id of ed.wids) keys.add('w' + id);
    for (const p of [ed.a, ed.b]) if (adj.get(p).size === 2) for (const k2 of adj.get(p)) stack.push(k2);
  }
  sel = keys;
}

function closeChain() {
  const ws = selWires();
  if (!ws.length) return;
  const { edges, adj } = graph();
  const start = K(ws[0].x1, ws[0].y1), comp = new Set([start]), st = [start];
  while (st.length) {
    const p = st.pop();
    for (const k of adj.get(p) || []) {
      const ed = edges.get(k), q = ed.a === p ? ed.b : ed.a;
      if (!comp.has(q)) { comp.add(q); st.push(q); }
    }
  }
  const ends = [...comp].filter(p => p[0] !== 'x' && adj.get(p).size === 1);
  if (ends.length !== 2) {
    toast(ends.length ? 'Замкнуть можно цепочку ровно с двумя свободными концами' : 'Этот контур уже замкнут');
    return;
  }
  const [a, b] = ends.map(p => { const [x, y] = p.split(',').map(Number); return { x, y }; });
  const onWire = q => state.wires.some(w => (w.x1 === w.x2
    ? q.x === w.x1 && q.y >= Math.min(w.y1, w.y2) && q.y <= Math.max(w.y1, w.y2)
    : q.y === w.y1 && q.x >= Math.min(w.x1, w.x2) && q.x <= Math.max(w.x1, w.x2)));
  let path = [a, b];
  if (a.x !== b.x && a.y !== b.y) {
    const c1 = { x: b.x, y: a.y }, c2 = { x: a.x, y: b.y };
    path = [a, onWire(c1) && !onWire(c2) ? c2 : c1, b];
  }
  const prev = snap();
  addWires(path);
  commit(prev);
  toast('Контур замкнут');
}

/* ======================================================================
   Мышь
   ====================================================================== */
const mobile = matchMedia('(max-width: 760px)');
const touches = new Map();
const area = () => mobile.matches ? { x0: 0, x1: innerWidth } : ({ x0: leftP.getBoundingClientRect().right, x1: rightP.getBoundingClientRect().left });
function toWorld(ev) {
  const r = svg.getBoundingClientRect();
  return { x: (ev.clientX - r.left - V.x) / V.k, y: (ev.clientY - r.top - V.y) / V.k };
}
function overPanel(ev) {
  return [leftP, rightP].some(p => {
    const r = p.getBoundingClientRect();
    return ev.clientX >= r.left - 4 && ev.clientX <= r.right + 4 && ev.clientY >= r.top - 4 && ev.clientY <= r.bottom + 4;
  });
}
const pathD = pts => 'M' + pts.map(p => `${p.x} ${p.y}`).join('L');
const samePt = (a, b) => a.x === b.x && a.y === b.y;
const gridPt = p => termAt(p) || { x: snapG(p.x), y: snapG(p.y) };
let lastDown = { t: 0, key: null };
function isDbl(key) {
  const now = performance.now(), d = lastDown.key === key && now - lastDown.t < 400;
  lastDown = d ? { t: 0, key: null } : { t: now, key };
  return d;
}
function blurInputs() {
  const a = document.activeElement;
  if (a && a !== document.body && a.blur) a.blur();
}

svg.addEventListener('contextmenu', ev => ev.preventDefault());
function pinchStart() {
  const [a, b] = [...touches.values()];
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  act = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: V.k, wx: (mx - V.x) / V.k, wy: (my - V.y) / V.k };
}
svg.addEventListener('pointerdown', ev => {
  if (ev.pointerType === 'touch') {
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (touches.size === 2) {                    // два пальца: масштаб и сдвиг
      if (act) endAct(true);
      document.body.classList.remove('grabbing');
      pinchStart();
      return;
    }
  }
  if (act) return;
  if (mobile.matches) closeDrawers();
  blurInputs();
  closeMenu();
  if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && (spaceDown || tool === 'hand'))) {
    ev.preventDefault();
    svg.setPointerCapture(ev.pointerId);
    act = { type: 'pan', sx: ev.clientX, sy: ev.clientY, vx: V.x, vy: V.y };
    document.body.classList.add('grabbing');
    return;
  }
  if (ev.button !== 0) return;
  svg.setPointerCapture(ev.pointerId);
  const p = toWorld(ev);
  if (tool === 'pen') { penClick(gridPt(p)); return; }
  pre = snap();
  if (tool === 'text') {
    const e = newEl('T');
    placeEl(e, p.x, p.y);
    sel = new Set(['e' + e.id]);
    commit(pre);
    setTool('select');
    draw();
    setTimeout(focusLabel, 0);
    return;
  }
  const nNode = ev.target.closest('[data-n]'), elNode = ev.target.closest('[data-e]'), wNode = ev.target.closest('[data-w]');
  const t = nNode ? null : termAt(p);
  if (!nNode && !t && elNode) {
    const e = byId(+elNode.dataset.e);
    if (ev.shiftKey) { tog('e' + e.id); render(); return; }
    if (isDbl('e' + e.id)) {                         // двойной клик — правка подписи
      ev.preventDefault();
      setSel(['e' + e.id]);
      draw();
      setTimeout(focusLabel, 0);
      return;
    }
    sel = new Set(['e' + e.id]);
    act = { type: 'move', e, dx: p.x - e.x, dy: p.y - e.y, sx: ev.clientX, sy: ev.clientY, moved: false };
    render();
    return;
  }
  let start = t || { x: snapG(p.x), y: snapG(p.y) }, nKey = null;
  if (nNode) {
    nKey = nNode.dataset.n;
    const [x, y] = nKey.split(',').map(Number);
    start = { x, y };
  }
  act = {
    type: 'pend', start, p0: p, shift: ev.shiftKey, sx: ev.clientX, sy: ev.clientY, nKey,
    elId: elNode ? +elNode.dataset.e : null, wId: wNode ? +wNode.dataset.w : null,
  };
});

window.addEventListener('pointermove', ev => {
  if (touches.has(ev.pointerId)) touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (act && act.type === 'pinch') {
    if (touches.size < 2) return;
    const [a, b] = [...touches.values()];
    const k = clamp(act.k0 * Math.hypot(a.x - b.x, a.y - b.y) / act.d0, 0.25, 4);
    V.k = k;
    V.x = (a.x + b.x) / 2 - act.wx * k;
    V.y = (a.y + b.y) / 2 - act.wy * k;
    render();
    return;
  }
  if (!act && tool === 'pen' && pen) {
    const c = gridPt(toWorld(ev));
    if (!pen.cur || !samePt(c, pen.cur)) { pen.cur = c; render(); }
    return;
  }
  if (!act) return;
  if (act.type === 'pan') {
    V.x = act.vx + ev.clientX - act.sx;
    V.y = act.vy + ev.clientY - act.sy;
    render();
    return;
  }
  const far = Math.hypot(ev.clientX - act.sx, ev.clientY - act.sy) > 4;
  const p = toWorld(ev);
  if (act.type === 'pend' && far) {
    if (act.shift) act.type = 'marquee';
    else { act.type = 'wire'; sel = new Set(); }
  }
  if (act.type === 'marquee') {
    act.p1 = p;
    marquee = { a: act.p0, b: p };
    render();
    return;
  }
  if (act.type === 'wire') {
    act.pts = lPath(act.start, { x: snapG(p.x), y: snapG(p.y) });
    draft = pathD(act.pts);
    render();
    return;
  }
  if (act.type === 'move' || act.type === 'new') {
    if (!far && !act.moved) return;
    act.moved = true;
    if (act.type === 'new') {
      act.e.hidden = overPanel(ev);
      if (act.e.hidden) { hlWire = null; render(); return; }
    }
    placeEl(act.e, p.x - act.dx, p.y - act.dy);
    render();
  }
});

function selectRect(a, b) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  for (const w of state.wires) if (inside(w.x1, w.y1) && inside(w.x2, w.y2)) sel.add('w' + w.id);
  for (const e of state.els) if (!e.hidden && inside(e.x, e.y)) sel.add('e' + e.id);
}

function endAct(cancel) {
  const a = act;
  act = null; draft = null; hlWire = null; marquee = null;
  document.body.classList.remove('grabbing');
  if (!a || a.type === 'pan') { render(); return; }
  if (cancel) { load(pre); return; }
  if (a.type === 'wire') addWires(a.pts || []);
  else if (a.type === 'marquee') { if (a.p1) selectRect(a.p0, a.p1); }
  else if (a.type === 'pend') {
    const key = a.nKey ? 'n' + a.nKey : a.elId != null ? 'e' + a.elId : a.wId != null ? 'w' + a.wId : null;
    if (!key) { if (!a.shift) sel = new Set(); }
    else if (a.shift) tog(key);
    else if (key[0] === 'w' && isDbl(key)) { sel = new Set(); selectBranch(state.wires.filter(w => w.id === a.wId)); }
    else sel = new Set([key]);
  } else if (a.type === 'new') {
    if (!a.moved) {                         // клик по плитке — ставим в центр видимой области
      const A = area();
      a.e.hidden = false;
      placeEl(a.e, ((A.x0 + A.x1) / 2 - V.x) / V.k, (innerHeight / 2 - V.y) / V.k);
      while (state.els.some(o => o !== a.e && o.x === a.e.x && o.y === a.e.y)) a.e.y += 3 * G;
      hlWire = null;
      if (mobile.matches) closeDrawers();
    } else if (a.e.hidden) {                // бросили обратно на панель — отмена
      state.els = state.els.filter(x => x !== a.e);
      sel = new Set();
    }
  }
  commit(pre);
}
function pointerEnd(ev, cancel) {
  touches.delete(ev.pointerId);
  if (act && act.type === 'pinch') { if (touches.size < 2) { act = null; render(); } return; }
  endAct(cancel);
}
window.addEventListener('pointerup', ev => pointerEnd(ev, false));
window.addEventListener('pointercancel', ev => pointerEnd(ev, true));
window.addEventListener('blur', () => { spaceDown = false; render(); });

/* инструмент «Контур»: клики по точкам, клик в первую точку замыкает */
function penClick(p) {
  if (!pen) { pre = snap(); pen = { pts: [p], cur: p }; sel = new Set(); render(); return; }
  const last = pen.pts[pen.pts.length - 1];
  if (samePt(p, last)) { finishPen(false); return; }      // повторный клик в ту же точку — закончить
  const closing = pen.pts.length > 2 && samePt(p, pen.pts[0]);
  pen.pts.push(...lPath(last, p).slice(1));
  if (closing) finishPen(true); else render();
}
function finishPen(closed) {
  if (!pen) return;
  const pts = pen.pts;
  pen = null;
  if (pts.length < 2) { render(); return; }
  addWires(pts);
  commit(pre);
  if (closed) toast('Контур замкнут');
}
function setTool(t) {
  if (tool === 'pen' && t !== 'pen') finishPen(false);
  tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  $('#toolhint').hidden = t !== 'pen';
  render();
}
$('#toolbar').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.tool) setTool(b.dataset.tool);
  else if (b.id === 'undoBtn') { finishPen(false); undo(); }
  else if (b.id === 'redoBtn') redo();
  else if (b.id === 'addBtn') toggleDrawer(leftP, rightP);
  else if (b.id === 'propBtn') toggleDrawer(rightP, leftP);
});
function closeDrawers() { leftP.classList.remove('open'); rightP.classList.remove('open'); $('#addBtn').classList.remove('on'); $('#propBtn').classList.remove('on'); }
function toggleDrawer(p, other) {
  other.classList.remove('open');
  const on = p.classList.toggle('open');
  $('#addBtn').classList.toggle('on', p === leftP && on);
  $('#propBtn').classList.toggle('on', p === rightP && on);
}
$('#penDone').onclick = () => finishPen(false);

/* масштаб */
function zoomAt(sx, sy, k2) {
  k2 = clamp(k2, 0.25, 4);
  V.x = sx - (sx - V.x) * k2 / V.k;
  V.y = sy - (sy - V.y) * k2 / V.k;
  V.k = k2;
  render();
}
const zoomBy = f => { const A = area(); zoomAt((A.x0 + A.x1) / 2, innerHeight / 2, V.k * f); };
svg.addEventListener('wheel', ev => {
  ev.preventDefault();
  const r = svg.getBoundingClientRect();
  const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
  zoomAt(ev.clientX - r.left, ev.clientY - r.top, V.k * Math.exp(-dy * 0.0016));
}, { passive: false });

function fit() {
  draw();
  const bb = scene.getBBox(), A = area(), w = A.x1 - A.x0, h = innerHeight;
  if (!bb.width && !bb.height) { V = { x: A.x0 + 60, y: 60, k: 1 }; render(); return; }
  const k = clamp(Math.min((w - 120) / bb.width, (h - 200) / bb.height), 0.4, 1.5);
  V = { k, x: A.x0 + w / 2 - (bb.x + bb.width / 2) * k, y: h / 2 - (bb.y + bb.height / 2) * k - 20 };
  render();
}
$('#zIn').onclick = () => zoomBy(1.25);
$('#zOut').onclick = () => zoomBy(1 / 1.25);
$('#zFit').onclick = fit;

/* ======================================================================
   Действия с выделенным
   ====================================================================== */
const dragged = () => (act && (act.type === 'move' || act.type === 'new') ? act.e : null);

function rotSel(n) {
  const de = dragged();
  if (de) { if (!DEFS[de.t].norot) { de.r = (de.r + n) & 3; render(); } return; }
  const els = selEls().filter(e => !DEFS[e.t].norot);
  if (!els.length) return;
  const prev = snap();
  for (const e of els) e.r = (e.r + n) & 3;
  commit(prev);
}
function flipLabel() {
  const els = selEls();
  if (!els.length) return;
  const prev = snap();
  for (const e of els) e.lf = !e.lf;
  commit(prev);
}
function setDash(on) {
  const ws = selWires();
  if (!ws.length) return;
  const prev = snap();
  for (const w of ws) { if (on) w.dash = 1; else delete w.dash; }
  commit(prev);
}
function setDots(show) {
  const ns = selNodes(), prev = snap();
  state.nodots = state.nodots.filter(k => !ns.includes(k));
  if (!show) state.nodots.push(...ns);
  commit(prev);
}
function delSel() {
  if (!sel.size || act) return;
  const prev = snap(), ns = selNodes();
  const onlyNodes = ns.length === sel.size;
  state.els = state.els.filter(e => !sel.has('e' + e.id));
  state.wires = state.wires.filter(w => !sel.has('w' + w.id));
  for (const k of ns) if (!state.nodots.includes(k)) state.nodots.push(k);
  if (!onlyNodes) sel = new Set();
  commit(prev);
}
function focusLabel() {
  propsSig = '';
  updateProps();
  const i = $('#pLabel');
  if (i) { i.focus(); i.select(); }
}

/* клавиатура (по ev.code — работает и в русской раскладке) */
window.addEventListener('keydown', ev => {
  if (ev.target.closest && ev.target.closest('input, textarea')) return;
  const mod = ev.ctrlKey || ev.metaKey;
  if (ev.code === 'Space') {
    ev.preventDefault();
    if (!spaceDown) { spaceDown = true; render(); }
    return;
  }
  if (mod && ev.code === 'KeyZ') { ev.preventDefault(); if (!act) { finishPen(false); (ev.shiftKey ? redo : undo)(); } return; }
  if (mod && ev.code === 'KeyY') { ev.preventDefault(); if (!act) redo(); return; }
  if (mod) return;
  switch (ev.code) {
    case 'Delete': case 'Backspace': ev.preventDefault(); delSel(); break;
    case 'KeyV': setTool('select'); break;
    case 'KeyP': case 'KeyW': setTool('pen'); break;
    case 'KeyT': setTool('text'); break;
    case 'KeyH': setTool('hand'); break;
    case 'KeyR': rotSel(1); break;
    case 'KeyF': rotSel(2); break;
    case 'KeyL': flipLabel(); break;
    case 'Enter':
      if (pen) finishPen(false);
      else if (selEl()) { ev.preventDefault(); focusLabel(); }
      break;
    case 'Escape':
      if (act) endAct(true);
      else if (pen) finishPen(false);
      else { closeMenu(); setSel([]); }
      break;
    case 'Equal': case 'NumpadAdd': zoomBy(1.25); break;
    case 'Minus': case 'NumpadSubtract': zoomBy(1 / 1.25); break;
    case 'Digit0': case 'Numpad0': fit(); break;
  }
});
window.addEventListener('keyup', ev => {
  if (ev.code === 'Space') { spaceDown = false; render(); }
});

/* ======================================================================
   Левая панель: элементы, поиск, меню файла
   ====================================================================== */
function buildPalette(q = '') {
  q = q.trim().toLowerCase();
  let h = '';
  for (const [title, list] of GROUPS) {
    const items = list.filter(t => { const d = DEFS[t]; return !q || (d.name + ' ' + (d.full || '')).toLowerCase().includes(q); });
    if (!items.length) continue;
    h += `<div class="grp">${title}</div><div class="tiles">`;
    for (const t of items) {
      const d = DEFS[t];
      const icon = d.icon ? d.icon() : d.draw({ r: 0, lf: false });
      const tip = (d.full || d.name) + (d.gost ? ', ' + d.gost : '');
      h += `<div class="tile" data-t="${t}" title="${esc(tip)}">` +
        `<svg viewBox="${d.ivb || '-46 -26 92 52'}"><g ${ROOT} stroke-width="2.4">${icon}</g></svg>` +
        `<span>${d.name}</span></div>`;
    }
    h += '</div>';
  }
  $('#palette').innerHTML = h || '<p class="empty">Такого элемента нет. Попробуйте «резистор» или «источник».</p>';
}
$('#search').addEventListener('input', ev => buildPalette(ev.target.value));
$('#palette').addEventListener('pointerdown', ev => {
  const tile = ev.target.closest('.tile');
  if (!tile || ev.button !== 0 || act) return;
  ev.preventDefault();
  blurInputs();
  if (tool !== 'select') setTool('select');
  tile.setPointerCapture(ev.pointerId);
  pre = snap();
  const e = newEl(tile.dataset.t);
  e.hidden = true;
  sel = new Set(['e' + e.id]);
  act = { type: 'new', e, dx: 0, dy: 0, sx: ev.clientX, sy: ev.clientY, moved: false };
});

const menu = $('#menu'), menuBtn = $('#menuBtn');
function closeMenu() { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
menuBtn.onclick = ev => {
  ev.stopPropagation();
  menu.hidden = !menu.hidden;
  menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
};
document.addEventListener('click', ev => { if (!menu.contains(ev.target) && ev.target !== menuBtn) closeMenu(); });


/* ======================================================================
   Экспорт
   ====================================================================== */
function exportSVG(unit) {
  const body = sceneSVG(false);
  measure.innerHTML = body;
  const bb = measure.getBBox();
  measure.innerHTML = '';
  if (!state.els.length && !state.wires.length) return null;
  const pad = 20;
  const x = Math.floor(bb.x - pad), y = Math.floor(bb.y - pad);
  const w = Math.ceil(bb.width + 2 * pad), h = Math.ceil(bb.height + 2 * pad);
  const size = unit === 'mm'
    ? `width="${f2(w / MM)}mm" height="${f2(h / MM)}mm"`
    : `width="${w * unit}" height="${h * unit}"`;
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="${x} ${y} ${w} ${h}" color="#000">` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/><g ${ROOT}>${body}</g></svg>`;
  return { svg: svgText, w, h };
}

async function renderPNG() {
  const ex = exportSVG(PNG_SCALE);
  if (!ex) return null;
  const url = URL.createObjectURL(new Blob([ex.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url; });
    const c = document.createElement('canvas');
    c.width = ex.w * PNG_SCALE;
    c.height = ex.h * PNG_SCALE;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
    const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), MM * PNG_SCALE * 1000);
    return { bytes, w: ex.w, h: ex.h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8, from = 0, to = u8.length) {
  let c = 0xFFFFFFFF;
  for (let i = from; i < to; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function concat(arrs) {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let p = 0;
  for (const a of arrs) { out.set(a, p); p += a.length; }
  return out;
}

/* записываем в PNG реальное разрешение — Word вставит картинку в натуральную величину */
function setPngDpi(png, ppm) {
  const phys = new Uint8Array(21), dv = new DataView(phys.buffer);
  dv.setUint32(0, 9);
  phys.set([0x70, 0x48, 0x59, 0x73], 4);           // 'pHYs'
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); phys[16] = 1;
  dv.setUint32(17, crc32(phys, 4, 17));
  const parts = [png.subarray(0, 8)];
  const src = new DataView(png.buffer, png.byteOffset, png.byteLength);
  for (let i = 8; i < png.length;) {
    const len = src.getUint32(i), end = i + 12 + len;
    const type = String.fromCharCode(png[i + 4], png[i + 5], png[i + 6], png[i + 7]);
    if (type !== 'pHYs') parts.push(png.subarray(i, end));
    if (type === 'IHDR') parts.push(phys);
    i = end;
  }
  return concat(parts);
}

/* минимальный ZIP без сжатия (формат «stored») — этого достаточно для .docx */
function makeZip(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + data.length;
  }
  const cd = concat(central);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cd.length, true); end.setUint32(16, off, true);
  return concat([...chunks, cd, new Uint8Array(end.buffer)]);
}

function buildDocx(png, wPx, hPx, caption) {
  // поля по ГОСТ 7.32: слева 30, справа 15 → ширина текста 165 мм
  const s = Math.min(1, 165 / (wPx / MM), 225 / (hPx / MM));
  const cx = Math.round(wPx / MM * s * 36000), cy = Math.round(hPx / MM * s * 36000);
  const W = 'http://schemas.openxmlformats.org';
  const capXml = caption ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="240"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr><w:t xml:space="preserve">${esc(caption)}</w:t></w:r></w:p>` : '';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}/wordprocessingml/2006/main" xmlns:r="${W}/officeDocument/2006/relationships" xmlns:wp="${W}/drawingml/2006/wordprocessingDrawing" xmlns:a="${W}/drawingml/2006/main" xmlns:pic="${W}/drawingml/2006/picture"><w:body>` +
    `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Схема"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="${W}/drawingml/2006/picture"><pic:pic>` +
    `<pic:nvPicPr><pic:cNvPr id="0" name="schema.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>` + capXml +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>` +
    `</w:body></w:document>`;
  return makeZip([
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${W}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${W}/package/2006/relationships"><Relationship Id="rId1" Type="${W}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${W}/package/2006/relationships"><Relationship Id="rIdImg" Type="${W}/officeDocument/2006/relationships/image" Target="media/schema.png"/></Relationships>` },
    { name: 'word/document.xml', data: doc },
    { name: 'word/media/schema.png', data: png },
  ]);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

let toastT = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2200);
}
const EMPTY = 'Схема пустая. Перетащите элементы с левой панели';
const fileBase = () => 'schema-' + new Date().toISOString().slice(0, 10);

/* экспорт */
let exFmt = 'png';
const FMT = { png: 'Скачать PNG', docx: 'Скачать Word', svg: 'Скачать SVG' };
$('#exFmt').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  exFmt = b.dataset.f;
  for (const x of $('#exFmt').children) x.classList.toggle('on', x === b);
  $('#exGo').textContent = FMT[exFmt];
  $('#capWrap').hidden = exFmt !== 'docx';
});
$('#exGo').onclick = async () => {
  if (exFmt === 'svg') {
    const ex = exportSVG('mm');
    if (!ex) return toast(EMPTY);
    download(new Blob([ex.svg], { type: 'image/svg+xml' }), fileBase() + '.svg');
    return;
  }
  const r = await renderPNG();
  if (!r) return toast(EMPTY);
  if (exFmt === 'png') download(new Blob([r.bytes], { type: 'image/png' }), fileBase() + '.png');
  else {
    const zip = buildDocx(r.bytes, r.w, r.h, $('#caption').value.trim());
    download(new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fileBase() + '.docx');
  }
};
$('#exCopy').onclick = async () => {
  try {
    const r = await renderPNG();
    if (!r) return toast(EMPTY);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([r.bytes], { type: 'image/png' }) })]);
    toast('Картинка скопирована. Вставьте в Word через Ctrl+V');
  } catch {
    toast('Браузер не дал доступ к буферу обмена. Скачайте PNG');
  }
};

/* файл */
function clearAll() {
  if (!state.els.length && !state.wires.length) return;
  if (!confirm('Начать новую схему? Текущую можно вернуть через Ctrl+Z')) return;
  const prev = snap();
  state.els = []; state.wires = []; state.nodots = [];
  sel = new Set();
  commit(prev);
}
menu.addEventListener('click', ev => {
  const b = ev.target.closest('[data-m]');
  if (!b) return;
  closeMenu();
  if (b.dataset.m === 'new') clearAll();
  else if (b.dataset.m === 'open') $('#file').click();
  else {
    const data = { app: 'toe-schema', v: 2, els: state.els.filter(e => !e.hidden), wires: state.wires, nodots: state.nodots };
    download(new Blob([JSON.stringify(data)], { type: 'application/json' }), fileBase() + '.json');
  }
});
$('#file').onchange = async ev => {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    const num = v => Number.isFinite(v);
    const els = (d.els || []).filter(e => DEFS[e.t] && num(e.x) && num(e.y))
      .map(e => ({ id: 0, t: e.t, x: e.x, y: e.y, r: (e.r | 0) & 3, lf: !!e.lf, label: String(e.label ?? '') }));
    const wires = (d.wires || []).filter(w => [w.x1, w.y1, w.x2, w.y2].every(num) && (w.x1 === w.x2 || w.y1 === w.y2))
      .map(w => ({ id: 0, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, ...(w.dash ? { dash: 1 } : {}) }));
    const prev = snap();
    state = { els, wires, nodots: (d.nodots || []).filter(k => typeof k === 'string'), nid: 1 };
    for (const o of [...els, ...wires]) o.id = state.nid++;
    sel = new Set();
    commit(prev);
    fit();
    toast('Схема открыта');
  } catch {
    toast('Не получилось прочитать файл. Нужен .json, сохранённый этим редактором');
  }
};

/* ======================================================================
   Старт
   ====================================================================== */
function demo() {
  const W = (x1, y1, x2, y2) => ({ id: state.nid++, x1, y1, x2, y2 });
  const E = (t, x, y, r, label) => ({ id: state.nid++, t, x, y, r, lf: false, label });
  state.wires = [W(100, 100, 420, 100), W(420, 100, 420, 300), W(100, 300, 420, 300), W(100, 100, 100, 300), W(260, 100, 260, 300)];
  state.els = [
    E('E', 100, 200, 3, 'E_1'), E('R', 180, 100, 0, 'R_1'), E('A', 340, 100, 0, ''),
    E('R', 260, 200, 1, 'R_2'), E('L', 420, 200, 1, 'L_1'), E('I', 180, 300, 2, 'I_1'),
  ];
}

buildPalette();
try {
  const saved = localStorage.getItem(STORE);
  if (saved) {
    const d = JSON.parse(saved);
    state = { els: d.els || [], wires: d.wires || [], nodots: d.nodots || [], nid: d.nid || 1 };
  } else demo();
} catch { demo(); }
normalize();
fit();
window.addEventListener('resize', render);
