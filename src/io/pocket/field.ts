/** The field notes pocket sheet: an adventurer's notebook, where everything sits on a 4.5 mm dot grid of 14 × 21 squares. */
import { ABILITIES, SKILLS, signed, titleCase } from '../../data/util';
import type { Character } from '../../model/character';
import type { Sheet } from '../../rules/derive';
import type { Fonts } from '../pdfReference';
import type { Run } from '../reference';
import { type SpellLine, attackRows, featureBlocks, labelRun, limitedUses, spellLines, turnLists } from './content';
import type { DetailStyle } from './details';
import { type Draw, type Img, K, type Pen, fitText, linesHeight, para, splitLines } from './pen';

const U = 4.5;
const X = 5.625;
const Y = 6;
const W = 14 * U;
/** Left edge of column c and top of row r (both from 1). */
const gx = (c: number) => X + (c - 1) * U;
const gy = (r: number) => Y + (r - 1) * U;
const INK = '#333';
const TEXT = 2.54; // 7.2 pt

/* ------------------------------------------------------------------- icons */

/** Icons on a 10 × 10 square: line art, and an optional solid part. */
type Icon = [lines: string, solid?: string];
const I = {
  gem: ['M5 .4L9 5L5 9.6L1 5Z'],
  heart: ['M5 9.2C2 6.7 .4 5.1 .4 3A2.4 2.4 0 0 1 5 2.2A2.4 2.4 0 0 1 9.6 3C9.6 5.1 8 6.7 5 9.2Z'],
  skull: ['M5 .4A4.3 4.3 0 0 1 9.3 4.6C9.3 6 8.6 6.8 7.7 7.4V9.6H2.3V7.4C1.4 6.8 .7 6 .7 4.6A4.3 4.3 0 0 1 5 .4Z', 'M2.7 4.6A.75 .75 0 1 1 4.2 4.6A.75 .75 0 1 1 2.7 4.6ZM5.8 4.6A.75 .75 0 1 1 7.3 4.6A.75 .75 0 1 1 5.8 4.6Z'],
  swords: ['M1 1L7 7M9 1L3 7M1.4 6.2L3.8 8.6M8.6 6.2L6.2 8.6M2.4 7.6L1 9M7.6 7.6L9 9'],
  d20: ['M5 .4L9 2.7V7.3L5 9.6L1 7.3V2.7ZM5 2.8L7.4 6.6H2.6Z'],
  eye: ['M.5 5Q5 .5 9.5 5Q5 9.5 .5 5Z', 'M5 3.8A1.2 1.2 0 1 1 5 6.2A1.2 1.2 0 0 1 5 3.8Z'],
  book: ['M5 2.2Q3 .8 .6 1.4V8.2Q3 7.6 5 9Q7 7.6 9.4 8.2V1.4Q7 .8 5 2.2ZM5 2.2V9'],
  flame: ['M5 .5Q8.6 3.6 8.4 6.4Q8 9.5 5 9.5Q2 9.5 1.6 6.4Q1.6 4.8 3 3.4Q3.4 4.8 4.4 5Q3.8 2.6 5 .5Z'],
  glass: ['M2 .6H8M2 9.4H8M2.6 .6Q2.6 3.6 5 5Q7.4 3.6 7.4 .6M2.6 9.4Q2.6 6.4 5 5Q7.4 6.4 7.4 9.4'],
  scroll: ['M2.4 1H8.4V7.4Q8.4 9 7 9H1.6Q.6 9 .6 7.6H5.6Q5.6 9 7 9M2.4 1Q1 1 1 2.4H2.4V7.6M4 3.4H7M4 5.2H7'],
  bag: ['M3.4 3.4Q1 5.6 1 7.4Q1 9.4 3 9.4H7Q9 9.4 9 7.4Q9 5.6 6.6 3.4ZM3.2 3.4H6.8M3.6 3.2L2.8 .8Q5 1.8 7.2 .8L6.4 3.2'],
  quill: ['M1 9.4L4 5.6Q5 1.4 9.4 .6Q9.2 5.4 5 7.2L3.2 7M3.4 6.4L7 3'],
  action: ['', 'M5 1A4 4 0 1 1 5 9A4 4 0 0 1 5 1Z'],
  bonus: ['', 'M5 .8L9.4 8.8H.6Z'],
  react: ['', 'M5 0L6.4 3.6L10 5L6.4 6.4L5 10L3.6 6.4L0 5L3.6 3.6Z'],
  ring: ['M5 2.4A3.5 3.5 0 1 1 5 9.4A3.5 3.5 0 0 1 5 2.4ZM3.6 2.6L3 1.4L4 .4H6L7 1.4L6.4 2.6'],
  door: ['M3 1H7V9H3Z'],
  stairs: ['M1 2V8M3.7 2V8M6.4 2V8M9 2V8M1 2H9M1 8H9'],
  trap: ['M1.6 1.6L8.4 8.4M8.4 1.6L1.6 8.4'],
  loot: ['M1 4Q1 1.6 3 1.6H7Q9 1.6 9 4V8.6H1ZM1 4.6H9M4.2 4.6H5.8V6.4H4.2Z'],
} satisfies Record<string, Icon>;

function icon(pen: Pen, [lines, solid]: Icon, x: number, y: number, size = 3) {
  const at = { x, y, s: size / 10 };
  if (lines) pen.p(lines, 0.75, 'none', K, at);
  if (solid) pen.p(solid, 0, K, 'none', at);
}
/** A row of the same icon; returns where it ends. */
function icons(pen: Pen, i: Icon, n: number, x: number, y: number, size = 3) {
  for (let k = 0; k < n; k++) icon(pen, i, x + k * (size + 0.3), y, size);
  return x + n * (size + 0.3);
}

/* ------------------------------------------------------------------- parts */

const white = (pen: Pen, x: number, y: number, w: number, h: number) => pen.p(`M${x} ${y}H${x + w}V${y + h}H${x}Z`, 0, '#fff');
const ital = (pen: Pen, x: number, y: number, text: string, o: { a?: 'start' | 'middle' | 'end'; size?: number; c?: string } = {}) => pen.t(x, y, text, o.size ?? TEXT, { a: o.a ?? 'start', b: false, i: true, c: o.c ?? INK });

const DOTS = Array.from({ length: 22 }, (_, r) => Array.from({ length: 15 }, (_, c) => `M${X + c * U} ${Y + r * U}h.01`).join('')).join('');
const dots = (pen: Pen) => pen.p(DOTS, 0.42, 'none', '#9c9c9c');

/** The black ribbon bookmark hanging from the top edge. */
const tab = (pen: Pen, n: number, label: string) => {
  const x = X + n * 9;
  pen.p('M.4 0H8.6V5.8L4.5 4.5L.4 5.8Z', 0, K, 'none', { x });
  pen.fit(x + 4.5, 2.9, 7.6, label, 2.4, { a: 'middle', b: true, c: '#fff' });
};

/** A section heading standing on a line: icon, title, side note and a tapering rule. */
const secAt = (pen: Pen, bottom: number, mark: Icon | undefined, title: string, small = '') => {
  white(pen, X, bottom - 4.05, W, 3.6);
  if (mark) icon(pen, mark, X, bottom - 4.3, 3.3);
  pen.fit(X + (mark ? 4.3 : 0), bottom - 1.2, small ? 44 : W - 5, title, 3.39, { b: true });
  if (small) ital(pen, X + W, bottom - 1.2, small, { a: 'end', size: 2.4 });
  pen.p(`M${X} ${bottom - 0.45}L${X + W} ${bottom}L${X} ${bottom + 0.45}Z`, 0, K, 'none');
};
const sec = (pen: Pen, r: number, mark: Icon, title: string, small = '') => secAt(pen, gy(r + 1), mark, title, small);

const scoop = (x: number, y: number, w: number, h: number, q: number) =>
  `M${x + q} ${y}H${x + w - q}A${q} ${q} 0 0 0 ${x + w} ${y + q}V${y + h - q}A${q} ${q} 0 0 0 ${x + w - q} ${y + h}H${x + q}A${q} ${q} 0 0 0 ${x} ${y + h - q}V${y + q}A${q} ${q} 0 0 0 ${x + q} ${y}Z`;

/** The scooped-corner plaque of a character sheet, with its name in the corner. */
const plaque = (pen: Pen, c: number, r: number, w: number, h: number, label = '', value: string | number = '', thick = false) => {
  const at = { x: gx(c), y: gy(r) };
  pen.p(scoop(0.3, 0.3, w * U - 0.6, h * U - 0.6, 1.3), thick ? 0.6 : 0.35, '#fff', K, at);
  if (thick) pen.p(scoop(1.1, 1.1, w * U - 2.2, h * U - 2.2, 1.3), 0.15, 'none', K, at);
  if (label) ital(pen, at.x + (thick ? 2.2 : 1.4), at.y + (thick ? 4.1 : 3.1), label);
  pen.fit(at.x + (w * U) / 2, at.y + h * U - 1.7, w * U - 3, value, 4.4, { a: 'middle' });
};

/** A line to write on, with its name under it. */
const ul = (pen: Pen, c: number, r: number, w: number, label: string, value: string, size = 3.6) => {
  const y = gy(r + 1);
  white(pen, gx(c), y + 0.3, pen.width(label, TEXT, { i: true }) + 0.6, 2.6);
  pen.hr(gx(c), y, gx(c) + w * U, K, 0.3);
  ital(pen, gx(c), y + 2.5, label);
  if (value) {
    // The name stops short of the emblem.
    const f = fitText(para(value), size > 4 ? 47 : w * U - 0.6, size > 4 ? 6.4 : 4, pen.fonts, size, 1.7);
    const h = linesHeight(f.lines, f.size);
    const tw = Math.max(0, ...f.lines.map((l) => l.segs.reduce((sum, g) => sum + g.font.widthOfTextAtSize(g.text, f.size), 0)));
    white(pen, gx(c), y - 0.5 - h, tw + 1, h);
    pen.lines(f.lines, gx(c) + 0.4, y - 0.4 - h, f.size);
  }
};

/** A white strip across part of a row. */
const strip = (pen: Pen, r: number, c = 1, w = 14) => white(pen, gx(c), gy(r) + 0.1, w * U, U - 0.2);

const pip = (pen: Pen, x: number, y: number, on = false, expert = false) => {
  pen.oval(x, y, 0.75, 0.75, 0.2, on ? K : '#fff');
  if (expert) pen.oval(x, y, 1.15, 1.15, 0.18, 'none');
};

/** Paragraphs starting at row r, on white so the dots don't show through. */
const prose = (pen: Pen, blocks: Run[][], r: number, rows: number, max = 2.6, min = 1.55) => {
  const f = fitText(blocks, W, rows * U - 1.4, pen.fonts, max, min);
  const h = linesHeight(f.lines, f.size);
  if (h) white(pen, X - 0.3, gy(r) + 0.8, W + 0.6, h + 0.5);
  pen.lines(f.lines, X, gy(r) + 0.7, f.size);
};

interface Item {
  text: string;
  right?: string;
  /** Circle before the text: filled, empty, or none. */
  mark?: boolean;
}
/** A list written on the grid's rows; long lists use half rows and more columns. `wide`: half rows first, for long names. */
const list = (pen: Pen, items: Item[], r: number, rows: number, cols = 1, wide = false) => {
  const plan = ([[cols, 1], wide ? [1, 2] : [2, 1], [2, 2], [3, 2]] as const).find(([c, k]) => c >= cols && c * k * rows >= items.length) ?? ([3, 2] as const);
  const [n, k] = plan;
  const per = rows * k;
  const shown: Item[] = items.length > n * per ? [...items.slice(0, n * per - 1), { text: `+ ${items.length - n * per + 1} more` }] : items;
  const pitch = U / k;
  const size = k === 1 ? 3 : 2;
  const cw = W / n;
  shown.forEach((it, i) => {
    const x = X + Math.floor(i / per) * cw;
    const y = gy(r) + ((i % per) + 1) * pitch - (k === 1 ? 1.2 : 0);
    const off = it.mark === undefined ? 0 : 2.4;
    if (it.mark !== undefined) pip(pen, x + 0.9, y - size * 0.3, it.mark);
    const rw = it.right ? Math.min(cw * 0.6, pen.width(it.right, size * 0.9, { i: true }) + 1.5) : 0;
    pen.fit(x + off, y, cw - off - rw - 1.5, it.text, size);
    if (it.right) pen.fit(x + cw - (n > 1 ? 1.5 : 0), y, rw, it.right, size * 0.9, { a: 'end', i: true });
  });
};

/** The d20 over crossed swords. */
const emblem = (pen: Pen, cx: number, cy: number) => {
  // Each sword is drawn along its own axis, then turned 45°.
  for (const s of [1, -1]) {
    const q = Math.SQRT1_2;
    const pt = (x: number, y: number) => `${(cx + (x * q - y * q * s)).toFixed(3)} ${(cy + (x * q * s + y * q)).toFixed(3)}`;
    const poly = (pts: [number, number][]) => `M${pts.map(([x, y]) => pt(x, y)).join('L')}Z`;
    pen.p(poly([[0, -8.6], [0.8, -7.2], [0.8, 3.4], [-0.8, 3.4], [-0.8, -7.2]]), 0.35);
    pen.p(poly([[-2.4, 3.4], [2.4, 3.4], [2.4, 4.3], [-2.4, 4.3]]), 0.35);
    pen.p(poly([[-0.45, 4.3], [0.45, 4.3], [0.45, 7], [-0.45, 7]]), 0.35);
    const [px, py] = pt(0, 7.6).split(' ').map(Number);
    pen.oval(px, py, 0.75, 0.75, 0, K);
  }
  const at = { x: cx, y: cy };
  pen.p('M0 -4.8L4.2 -2.4V2.4L0 4.8L-4.2 2.4V-2.4Z', 0.45, '#fff', K, at);
  pen.p('M0 -2.5L2.3 1.6H-2.3ZM0 -4.8V-2.5M4.2 -2.4L0 -2.5L-4.2 -2.4M4.2 -2.4L2.3 1.6L4.2 2.4M-4.2 -2.4L-2.3 1.6L-4.2 2.4M-2.3 1.6L0 4.8L2.3 1.6', 0.25, 'none', K, at);
};

const title = (pen: Pen) => {
  white(pen, X, Y + 0.3, pen.width('Field Notes', 8.82, { b: true }) + 1.5, 8.4);
  pen.t(X, Y + 7, 'Field Notes', 8.82, { a: 'start' });
  emblem(pen, gx(12) + 6.75, gy(1) + 6.75);
};

/* ------------------------------------------------------------------- pages */

function coverPage(char: Character, sheet: Sheet, portrait?: Img): Draw {
  return (pen) => {
    dots(pen);
    title(pen);
    ul(pen, 1, 4, 14, 'of the adventurer', char.details.name, 5);
    const [x, y] = [gx(1), gy(6)];
    pen.p(`M${x} ${y}H${x + 63}V${y + 45}H${x}Z`, 0.25, portrait ? '#fff' : 'none');
    if (portrait) pen.image(portrait, x + 1.5, y + 1.5, 60, 42);
    // The brass corners of a journal
    for (const [cx, sx] of [[-0.4, 1], [63.4, -1]])
      for (const [cy, sy] of [[-0.4, 1], [45.4, -1]]) {
        const pt = (a: number, b: number) => `${x + cx + a * sx} ${y + cy + b * sy}`;
        pen.p(`M${pt(0, 0)}L${pt(8.4, 0)}Q${pt(5.4, 1.4)} ${pt(4.6, 4.6)}Q${pt(1.4, 5.4)} ${pt(0, 8.4)}Z`, 0, K, 'none');
        pen.oval(x + cx + 2.1 * sx, y + cy + 2.1 * sy, 0.7, 0.7, 0);
      }
    ul(pen, 1, 18, 8, 'class and level', sheet.classLine);
    ul(pen, 10, 18, 5, 'species', sheet.speciesLine);
    ul(pen, 1, 20, 8, 'background', sheet.backgroundLine);
    ul(pen, 10, 20, 5, 'alignment', char.details.alignment);
  };
}

function fightPage(sheet: Sheet): Draw {
  return (pen) => {
    dots(pen);
    tab(pen, 0, 'fight');
    // Current hit points change the most, so they get the most room (and are left for the player).
    plaque(pen, 1, 1, 6, 4, 'hit points', '', true);
    plaque(pen, 7, 1, 4, 2, 'max', sheet.hpMax);
    plaque(pen, 7, 3, 4, 2, 'temp');
    const at = { x: gx(11), y: gy(1) };
    pen.p('M9 .4C11.6 2 14.6 2.6 17.2 2.6V8.6C17.2 13.4 13 16.4 9 17.8C5 16.4 .8 13.4 .8 8.6V2.6C3.4 2.6 6.4 2 9 .4Z', 0.6, '#fff', K, at);
    pen.p('M9 1.5C11.4 2.8 14 3.4 16.3 3.5V8.6C16.3 12.7 12.6 15.4 9 16.8C5.4 15.4 1.7 12.7 1.7 8.6V3.5C4 3.4 6.6 2.8 9 1.5Z', 0.15, 'none', K, at);
    ital(pen, at.x + 9, at.y + 5.6, 'AC', { a: 'middle' });
    pen.t(at.x + 9, at.y + 12.2, String(sheet.ac), 6.6, { b: false });
    plaque(pen, 1, 5, 4, 2, 'initiative', signed(sheet.initiative));
    plaque(pen, 5, 5, 4, 2, 'speed', sheet.speed.replace(/ ft/g, ''));
    plaque(pen, 9, 5, 6, 2, 'Hit Dice', sheet.hitDice);
    strip(pen, 7);
    const y = gy(7);
    ital(pen, X, y + 3.1, 'death saves');
    let x = X + pen.width('death saves', TEXT, { i: true }) + 1;
    x = icons(pen, I.heart, 3, x, y + 0.8) + 0.8;
    icons(pen, I.skull, 3, x, y + 0.8);
    for (let i = 0; i < 6; i++) pen.oval(X + W - 1.2 - (5 - i) * 2.8, y + 2.3, 1.1, 1.1, 0.22);
    ital(pen, X + W - 17, y + 3.1, 'exhaustion', { a: 'end' });
    sec(pen, 8, I.swords, 'Attacks', 'to hit · damage');
    // One row each, or half rows when there are many.
    const attacks = attackRows(sheet, 6);
    const k = attacks.length > 6 ? 2 : 1;
    const size = k === 1 ? 3 : 2;
    attacks.slice(0, 6 * k).forEach((a, i) => {
      const ay = gy(9) + (i + 1) * (U / k) - (k === 1 ? 1.2 : 0.55);
      pen.fit(X, ay, 27, a.name, size);
      pen.fit(X + 34, ay, 11, a.bonus, size, { a: 'middle' });
      pen.fit(X + W, ay, 22, a.damage, size, { a: 'end' });
    });
    sec(pen, 15, I.skull, 'Conditions', 'and damage taken');
  };
}

function skillsPage(sheet: Sheet): Draw {
  return (pen) => {
    dots(pen);
    tab(pen, 1, 'skills');
    ABILITIES.forEach((ab, i) => {
      const [c, r] = [1 + (i % 3) * 5, i < 3 ? 1 : 5];
      const at = { x: gx(c), y: gy(r) };
      plaque(pen, c, r, 4, 3);
      pen.p('M1.6 .3H16.4A1.3 1.3 0 0 0 17.7 1.6V3.9H.3V1.6A1.3 1.3 0 0 0 1.6 .3Z', 0, K, 'none', at);
      pen.line(at.x + 9.2, at.y + 4.4, at.x + 9.2, at.y + 12.6, '#aaa', 0.15);
      pen.oval(at.x + 4.9, at.y + 13.4, 3.6, 2, 0.35);
      pen.t(at.x + 9, at.y + 3.1, ab.toUpperCase(), 2.6, { c: '#fff' });
      pen.t(at.x + 4.9, at.y + 9.6, signed(sheet.abilities[ab].mod), 4.8, { b: false });
      pen.t(at.x + 4.9, at.y + 14.3, String(sheet.abilities[ab].score), 2.7, { b: false });
      pip(pen, at.x + 10.9, at.y + 6.2, sheet.saves[ab].prof);
      ital(pen, at.x + 12.2, at.y + 7, 'save', { size: 2.4 });
      pen.hr(at.x + 10.6, at.y + 11.4, at.x + 16.4, '#777');
      pen.t(at.x + 13.5, at.y + 10.9, signed(sheet.saves[ab].value), 3.2, { b: false });
    });
    sec(pen, 9, I.d20, 'Skills', 'filled circle: proficient');
    const skills = [...SKILLS].sort((a, b) => a.name.localeCompare(b.name));
    skills.forEach((k, i) => {
      const s = sheet.skills.find((x) => x.name === k.name);
      const r = 10 + (i % 9);
      const c = i < 9 ? 1 : 8;
      strip(pen, r, c, 7);
      const y = gy(r) + 3.2;
      pip(pen, gx(c) + 1.2, y - 0.85, s?.prof, s?.expertise);
      pen.left(gx(c) + 3, y, titleCase(k.name).replace(' Of ', ' of '), 2.65);
      const x2 = gx(c) + 7 * U - 1.6;
      pen.line(x2 - 6, y + 0.4, x2, y + 0.4, '#777', 0.2, [0.2, 0.5]);
      pen.t(x2 - 3, y - 0.1, signed(s?.value ?? 0), 2.8, { b: false });
    });
    sec(pen, 19, I.eye, 'Senses & tongues', 'and tools');
    const senses = [`Passive Perception ${sheet.passivePerception}`, sheet.darkvision ? `Darkvision ${sheet.darkvision} ft` : '', ...sheet.senses].filter(Boolean).join(', ');
    const p = sheet.profs;
    prose(pen, [[{ t: [senses, p.languages.join(', '), p.tools.join(', ')].filter(Boolean).join(' · ') }]], 20, 2, 2.6);
  };
}

function turnPage(sheet: Sheet): Draw {
  const t = turnLists(sheet);
  const d = sheet.defenses;
  const always = [
    ...(d.resist.length ? [labelRun('Resist', d.resist.join(', '))] : []),
    ...(d.immune.length ? [labelRun('Immune', d.immune.join(', '))] : []),
    ...(d.conditionImmune.length ? [labelRun("Can't be", d.conditionImmune.join(', '))] : []),
    ...(sheet.masteries.length ? [labelRun('Weapon mastery', sheet.masteries.map((m) => `${m.weaponName} (${m.mastery})`).join(', '))] : []),
  ];
  const items = (names: string[]) => names.map((text) => ({ text }));
  return (pen) => {
    dots(pen);
    tab(pen, 2, 'turn');
    sec(pen, 1, I.action, 'Action');
    strip(pen, 2);
    pen.fit(X, gy(2) + 3, W, 'Attack · Dash · Disengage · Dodge · Help · Hide · Ready · Search', TEXT, { i: true });
    list(pen, items(t.action), 3, 4, 2);
    sec(pen, 7, I.bonus, 'Bonus action');
    list(pen, items(t.bonus), 8, 4, 2);
    sec(pen, 12, I.react, 'Reaction', 'Opportunity Attack');
    list(pen, items(t.reaction), 13, 4, 2);
    sec(pen, 17, I.ring, 'Always on', 'auras, resistances');
    prose(pen, always, 18, 4, 2.5);
  };
}

function magicPage(sheet: Sheet, spells: Map<number, SpellLine[]>): Draw {
  const sc = sheet.spellcasting;
  const items = [...spells.entries()]
    .filter(([n]) => n > 0)
    .sort(([a], [b]) => a - b)
    .flatMap(([n, l]) => l.map((s): Item => ({ text: `${n}  ${s.name}`, right: [s.concentration && 'C', s.ritual && 'R'].filter(Boolean).join(' '), mark: s.prepared })));
  return (pen) => {
    dots(pen);
    tab(pen, 3, 'magic');
    plaque(pen, 1, 1, 4, 2, 'ability', sc.map((c) => c.ability.toUpperCase()).join('/'));
    plaque(pen, 6, 1, 4, 2, 'save DC', sc.map((c) => c.dc).join('/'));
    plaque(pen, 11, 1, 4, 2, 'attack', sc.map((c) => signed(c.attack)).join('/'));
    sec(pen, 3, I.gem, 'Spell slots');
    for (let i = 0; i < 9; i++) {
      const n = sheet.slots[i] ?? 0;
      const r = 4 + Math.floor(i / 3);
      const c = 1 + (i % 3) * 5;
      strip(pen, r, c, i % 3 === 2 ? 4 : 5);
      pen.left(gx(c), gy(r) + 3.2, String(i + 1), 2.8, { c: n ? K : '#aaa' });
      icons(pen, I.gem, n, gx(c) + 2.4, gy(r) + 0.8);
    }
    if (sheet.pact) {
      strip(pen, 7);
      ital(pen, X, gy(7) + 3.1, 'pact');
      icons(pen, I.gem, sheet.pact.count, X + 6, gy(7) + 0.8);
      ital(pen, X + W, gy(7) + 3.1, `slot level ${sheet.pact.level}`, { a: 'end' });
    }
    sec(pen, 8, I.flame, 'Cantrips');
    list(pen, (spells.get(0) ?? []).map((s) => ({ text: s.name, right: s.concentration ? 'C' : '' })), 9, 3, 2);
    sec(pen, 12, I.book, 'Spells', 'level, name, C or R');
    list(pen, items, 13, 9, items.length > 9 ? 2 : 1);
  };
}

function powersPage(sheet: Sheet): Draw {
  const f = featureBlocks(sheet);
  const p = sheet.profs;
  const training = [...p.armor, ...p.weapons];
  const feats = f.more.filter(([r]) => r.t === 'Feats: ');
  const uses = limitedUses(sheet).map((u) => ({ text: u.name, right: `____${u.count && ` / ${u.count}`}  ${u.rest}` }));
  // One or two more rows when that's enough for a line each; else half lines.
  const rows = Math.min(8, Math.max(6, uses.length > 8 ? Math.ceil(uses.length / 2) : uses.length));
  return (pen) => {
    dots(pen);
    tab(pen, 4, 'powers');
    sec(pen, 1, I.glass, 'Uses', 'how many · Short or Long Rest');
    list(pen, uses, 2, rows, 1, true);
    sec(pen, rows + 2, I.scroll, 'Features & traits');
    prose(pen, [...f.main, ...feats, ...(training.length ? [labelRun('Training', training.join(', '))] : [])], rows + 3, 19 - rows, 2.7);
  };
}

function packPage(char: Character, sheet: Sheet): Draw {
  const treasure = para(char.details.notes);
  const items = sheet.inventory.map((i) => ({ text: i.qty > 1 ? `${i.name} (${i.qty})` : i.name }));
  return (pen) => {
    dots(pen);
    tab(pen, 5, 'pack');
    sec(pen, 1, I.bag, 'Pack');
    icons(pen, I.gem, 3, X + W - 9.9, gy(1) + 0.7);
    ital(pen, X + W - 10.8, gy(2) - 1.2, 'attuned', { a: 'end', size: 2.4 });
    const rows = treasure.length ? 12 : 17;
    list(pen, items, 2, rows, items.length > rows ? 2 : 1);
    prose(pen, treasure, 14, 5, 2.5);
    (['cp', 'sp', 'ep', 'gp', 'pp'] as const).forEach((k, i) => {
      const [x, y] = [gx(1 + i * 3) + U, gy(20) + U];
      pen.oval(x, y, 4.3, 4.3, 0.4);
      const ring = Array.from({ length: 40 }, (_, j) => {
        const a = (j / 40) * Math.PI * 2;
        const b = a + Math.PI / 40;
        return `M${(Math.cos(a) * 3.4).toFixed(2)} ${(Math.sin(a) * 3.4).toFixed(2)}L${(Math.cos(b) * 3.4).toFixed(2)} ${(Math.sin(b) * 3.4).toFixed(2)}`;
      }).join('');
      pen.p(ring, 0.15, 'none', '#777', { x, y });
      ital(pen, x, y + 2.7, k.toUpperCase(), { a: 'middle', size: 2.1 });
      if (sheet.coins[k]) pen.fit(x, y + 0.5, 5.6, sheet.coins[k], 3.4, { a: 'middle' });
    });
  };
}

/** The back: the first room of a dungeon, hatched the way old modules are, to carry on from. */
function mapPage(): Draw {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [x0, y0, x1, y1, door] = [2 * U, 14 * U, 6 * U, 18 * U, 16 * U]; // the room; a corridor one square tall runs right from the door
  const cx1 = 9 * U;
  const hatch: string[] = [];
  const tuft = (x: number, y: number) => {
    const a = rnd() * Math.PI;
    const [dx, dy, l] = [Math.cos(a), Math.sin(a), 0.9 + rnd() * 0.5];
    for (const k of [-0.75, 0, 0.75]) hatch.push(`M${(x - dx * l - dy * k).toFixed(2)} ${(y - dy * l + dx * k).toFixed(2)}L${(x + dx * l - dy * k).toFixed(2)} ${(y + dy * l + dx * k).toFixed(2)}`);
  };
  const along = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const len = Math.hypot(bx - ax, by - ay);
    for (const off of [0.9, 2.5]) for (let t = 0; t <= len; t += 1.9) tuft(ax + ((bx - ax) * t) / len + nx * (off + rnd() * 0.5), ay + ((by - ay) * t) / len + ny * (off + rnd() * 0.5));
  };
  along(x0 - 2, y0, x1 + 2, y0, 0, -1);
  along(x0 - 2, y1, x1 + 2, y1, 0, 1);
  along(x0, y0, x0, y1, -1, 0);
  along(x1, y0, x1, door, 1, 0);
  along(x1, door + U, x1, y1, 1, 0);
  along(x1 + 2, door, cx1, door, 0, -1);
  along(x1 + 2, door + U, cx1, door + U, 0, 1);
  let inside = '';
  for (let x = x0; x <= x1; x += U) for (let y = y0; y <= y1; y += U) inside += `M${x} ${y}h.01`;
  return (pen) => {
    dots(pen);
    tab(pen, 6, 'map');
    const at = { x: X, y: Y };
    pen.p(hatch.join(''), 0.2, 'none', K, at);
    pen.p(`M${x0} ${y0}H${x1}V${y1}H${x0}ZM${x1} ${door}H${cx1 + 2}V${door + U}H${x1}Z`, 0, '#fff', 'none', at);
    pen.p(inside, 0.42, 'none', '#9c9c9c', at);
    pen.p(`M${cx1} ${door}H${x1}V${y0}H${x0}V${y1}H${x1}V${door + U}H${cx1}`, 0.6, 'none', K, at);
    pen.p(`M${x1 - 0.6} ${door + 0.9}h1.2v${U - 1.8}h-1.2Z`, 0.4, '#fff', K, at);
    const steps = Array.from({ length: 5 }, (_, i) => `M${x0 + 0.4 + i * 0.85} ${y0 + U * 2}v${U}`).join('');
    pen.p(`${steps}M${x0 + 0.4} ${y0 + U * 2}h3.4M${x0 + 0.4} ${y0 + U * 3}h3.4`, 0.22, 'none', K, at);
    white(pen, gx(3) + 1.4, gy(15) + 1.2, pen.width('you start here', TEXT, { i: true }) + 0.6, 2.8);
    ital(pen, gx(3) + 1.6, gy(15) + 3.4, 'you start here');
    // Compass rose
    const rose = { x: gx(11) + 6.75, y: gy(2) + 6.75, s: 0.675 };
    pen.oval(rose.x, rose.y, 3.1, 3.1, 0.27);
    pen.oval(rose.x, rose.y, 4.05, 4.05, 0.14, 'none');
    pen.p('M0 -9.4L1.6 -1.6L9 0L1.6 1.6L0 9L-1.6 1.6L-9 0L-1.6 -1.6Z', 0.4, '#fff', K, rose);
    pen.p('M0 -9.4V0L1.6 -1.6ZM9 0H0L1.6 1.6ZM0 9V0L-1.6 1.6ZM-9 0H0L-1.6 -1.6Z', 0.2, K, K, rose);
    // Key
    strip(pen, 21);
    const y = gy(21) + 3.1;
    pen.left(X, y, '1 square =', TEXT);
    pen.line(X + 12, y + 0.4, X + 17, y + 0.4, '#777', 0.2, [0.2, 0.5]);
    pen.left(X + 17.8, y, 'ft', TEXT);
    let x = X + W;
    for (const k of ['loot', 'trap', 'stairs', 'door'] as const) {
      ital(pen, x, y, k, { a: 'end' });
      x -= pen.width(k, TEXT, { i: true }) + 3.4;
      icon(pen, I[k], x, y - 2.4);
      x -= 1.2;
    }
  };
}

const folio = (pen: Pen, n: number) => pen.t(68.6, 103.6, String(n), TEXT, { a: 'end', b: false, c: '#999' });

const notesPage = (n?: number, ribbon = ''): Draw => (pen) => {
  dots(pen);
  if (ribbon) tab(pen, 3, ribbon);
  sec(pen, 1, I.quill, 'Notes');
  pen.line(X + W - 9, gy(2) - 1, X + W, gy(2) - 1, '#777', 0.2, [0.2, 0.5]);
  ital(pen, X + W - 10, gy(2) - 1.2, 'session', { a: 'end', size: 2.4 });
  if (n) folio(pen, n);
};

export function fieldBooklet(char: Character, sheet: Sheet, portrait?: Img): Draw[] {
  const spells = spellLines(sheet);
  return [
    coverPage(char, sheet, portrait),
    fightPage(sheet),
    skillsPage(sheet),
    turnPage(sheet),
    // Without spells, that page is for notes.
    sheet.spellcasting.length || spells.size ? magicPage(sheet, spells) : notesPage(undefined, 'notes'),
    powersPage(sheet),
    packPage(char, sheet),
    mapPage(),
  ];
}

/** Four pages of notes; the backstory and who the character is come first, if there's any. */
export function fieldInsert(char: Character, fonts: Fonts): Draw[] {
  const d = char.details;
  const room = 19.6 * U;
  // Set it as large as fits on one page; a longer one is set small and carries on over the notes pages.
  const story = fitText(para(d.backstory), W, room, fonts, 2.7, 2.1);
  const more = splitLines(story.rest, story.size, room);
  const self = ([['Personality', d.personality], ['Ideals', d.ideals], ['Bonds', d.bonds], ['Flaws', d.flaws], ['Allies', d.allies], ['Faction', d.faction]] as const).filter(([, t]) => t.trim()).map(([k, t]) => labelRun(k, t.replace(/\n+/g, ' ')));
  const look = ([['age', d.age], ['height', d.height], ['weight', d.weight], ['eyes', d.eyes], ['skin', d.skin], ['hair', d.hair]] as const).filter(([, t]) => t.trim()).map(([k, t]) => `${k} ${t}`);
  if (look.length) self.unshift(labelRun('Looks', look.join(', ')));
  const storyPage = (lines: typeof story.lines, n: number): Draw => (pen) => {
    dots(pen);
    white(pen, X - 0.3, gy(2) + 0.8, W + 0.6, linesHeight(lines, story.size) + 0.5);
    sec(pen, 1, I.quill, n === 9 ? 'Backstory' : 'Backstory, continued');
    pen.lines(lines, X, gy(2) + 0.7, story.size);
    folio(pen, n);
  };
  const selfPage: Draw = (pen) => {
    dots(pen);
    sec(pen, 1, I.eye, 'Who you are');
    prose(pen, self, 2, 20, 2.8);
    folio(pen, 10);
  };
  return [
    story.lines.length ? storyPage(story.lines, 9) : notesPage(9),
    self.length ? selfPage : notesPage(10),
    more[0] ? storyPage(more[0], 11) : notesPage(11),
    more[1] ? storyPage(more[1], 12) : notesPage(12),
  ];
}

/* --------------------------------------------------- features & spells */

export function fieldDetails(char: Character): DetailStyle {
  return {
    // This typeface is small for its size, so it's set larger than the classic sheet's.
    sizes: [2.4, 2.32, 2.25],
    x: X,
    w: W,
    top: 7.4,
    bottom: 99.4,
    nameSize: 3.2,
    labels: { features: 'Powers', spells: 'Magic' },
    group: { h: 6.6, draw: (pen, y, t) => secAt(pen, y + 5, I.scroll, t) },
    level: { h: 6.6, draw: (pen, y, n, slots) => secAt(pen, y + 5, n ? I.book : I.flame, n ? `Level ${n} spells` : 'Cantrips', n && slots ? `${slots} slot${slots > 1 ? 's' : ''}` : '') },
    frame: (pen, label, pageNo) => {
      tab(pen, label === 'Magic' ? 3 : 4, label.toLowerCase());
      folio(pen, pageNo);
    },
    cover: (pen, c) => {
      dots(pen);
      title(pen);
      ul(pen, 1, 4, 14, `of the adventurer · ${c.labels.join(' & ').toLowerCase()}${c.total > 1 ? ` · ${c.index} of ${c.total}` : ''}`, char.details.name, 5);
      const y = gy(6);
      pen.p(`M${X} ${y}H${X + W}V${y + 72}H${X}Z`, 0.25, '#fff');
      c.contents(X + 2.5, y + 5, W - 5, 66);
    },
    notes: notesPage(),
  };
}
