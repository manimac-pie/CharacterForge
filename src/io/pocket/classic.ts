/** The classic pocket sheet: the official character sheet's boxes, spread over eight pages. */
import { ABILITIES, ABILITY_NAMES, SKILLS, signed, titleCase } from '../../data/util';
import type { Character } from '../../model/character';
import type { Sheet } from '../../rules/derive';
import type { Fonts } from '../pdfReference';
import type { Run } from '../reference';
import { type SpellLine, attackRows, featureBlocks, labelRun, spellLines } from './content';
import type { DetailStyle } from './details';
import { type Draw, G, type Img, K, LEAD, MUTE, type Pen, fitText, para, splitLines } from './pen';

/* ----------------------------------------------------------------- shapes */

const oct = (x: number, y: number, w: number, h: number, q: number) => `M${x + q} ${y}H${x + w - q}L${x + w} ${y + q}V${y + h - q}L${x + w - q} ${y + h}H${x + q}L${x} ${y + h - q}V${y + q}Z`;
const corners = (sweep: 0 | 1) => (x: number, y: number, w: number, h: number, q: number) =>
  `M${x + q} ${y}H${x + w - q}A${q} ${q} 0 0 ${sweep} ${x + w} ${y + q}V${y + h - q}A${q} ${q} 0 0 ${sweep} ${x + w - q} ${y + h}H${x + q}A${q} ${q} 0 0 ${sweep} ${x} ${y + h - q}V${y + q}A${q} ${q} 0 0 ${sweep} ${x + q} ${y}Z`;
const soft = corners(1);
const scoop = corners(0);

/** Grey backing with a fine white line inside. */
const panel = (pen: Pen, x: number, y: number, w: number, h: number) => {
  pen.p(oct(x, y, w, h, 2), 0, G);
  pen.p(soft(x + 0.7, y + 0.7, w - 1.4, h - 1.4, 2), 0.2, 'none', '#fff');
};
/** The usual box: cut corners outside, rounded line inside, its name at the bottom. */
const bx = (pen: Pen, x: number, y: number, w: number, h: number, label = '') => {
  pen.p(oct(x, y, w, h, 1.3), 0.5);
  pen.p(soft(x + 0.55, y + 0.55, w - 1.1, h - 1.1, 2.4), 0.16, 'none');
  if (label) pen.t(x + w / 2, y + h - 1.5, label);
};
/** A box with scooped corners and bowed sides, for hit points and personality. */
const scroll = (pen: Pen, x: number, y: number, w: number, h: number, label = '') => {
  pen.p(scoop(x, y, w, h, 1.2), 0.5);
  pen.p(`M${x + 0.4} ${y + 2}Q${x + 1.5} ${y + h / 2} ${x + 0.4} ${y + h - 2}M${x + w - 0.4} ${y + 2}Q${x + w - 1.5} ${y + h / 2} ${x + w - 0.4} ${y + h - 2}`, 0.18, 'none');
  for (const a of [x + 1.5, x + w - 1.5]) for (const b of [y + 0.6, y + h - 0.6]) pen.oval(a, b, 0.3, 0.3, 0, K);
  if (label) pen.t(x + w / 2, y + h - 1.5, label);
};
const ring = (pen: Pen, x: number, y: number, r = 1, on = false) => {
  pen.oval(x, y, r, r, 0.28);
  if (on) pen.oval(x, y, r * 0.62, r * 0.62, 0, K);
};
/** The ribbon a name goes on, with grey brush strokes behind. */
const ribbon = (pen: Pen, y: number, h: number) => {
  pen.p(`M4.6 ${y + 1}L20 ${y - 3}L18 ${y - 4.4}L44 ${y - 5.4}L41 ${y - 4}L69.4 ${y - 3.4}L60 ${y - 1}L69.4 ${y + 2}L69.4 ${y + h}L58 ${y + h + 2.6}L61 ${y + h + 3.4}L30 ${y + h + 4.6}L33 ${y + h + 3.4}L4.6 ${y + h + 2}Z`, 0, G);
  pen.p(`M4.8 ${y + 3}H10V${y + h + 3.2}L4.8 ${y + h + 4}Z`);
  pen.p(`M7.6 ${y + h + 0.4}L12.4 ${y + h + 0.2}L12.4 ${y + h + 3}Z`, 0.3, '#bbb');
  pen.p(`M7.6 ${y + 0.6}C24 ${y - 2.4} 46 ${y + 3} 69.2 ${y - 0.4}V${y + h - 0.8}C46 ${y + h + 2.6} 24 ${y + h - 2.6} 7.6 ${y + h + 0.4}Z`, 0.5);
  pen.p(`M7.6 ${y + 1.5}C24 ${y - 1.5} 46 ${y + 3.9} 69.2 ${y + 0.5}M7.6 ${y + h - 0.5}C24 ${y + h - 3.5} 46 ${y + h + 1.7} 69.2 ${y + h - 1.7}`, 0.16, 'none');
};
const emblem = (pen: Pen) => {
  const at = { x: 13, y: 12.6, s: 1.35 };
  const hex = 'M0 -5L4.35 -2.5V2.5L0 5L-4.35 2.5V-2.5Z';
  pen.p(hex, 0.9, K, '#fff', at);
  pen.p(hex, 0, K, K, at);
  pen.p('M0 -2.6L2.4 1.7H-2.4ZM0 -5V-2.6M4.35 -2.5L0 -2.6L-4.35 -2.5M4.35 -2.5L2.4 1.7L4.35 2.5M-4.35 -2.5L-2.4 1.7L-4.35 2.5M-2.4 1.7L0 5L2.4 1.7', 0.3, 'none', '#fff', at);
};
const header = (pen: Pen, y: number, h: number) => {
  bx(pen, 6, y, 62.2, h);
  pen.p(`M5.6 ${y - 1.4}V${y + h + 1.4}L6.4 ${y + h - 1}V${y + 1}ZM68.6 ${y - 1.4}V${y + h + 1.4}L67.8 ${y + h - 1}V${y + 1}Z`, 0.3, K);
};
/** A rounded or square badge with a labelled bar to its right. */
const labelled = (pen: Pen, x: number, y: number, w: number, label: string, round = false) => {
  pen.p(oct(x + 2, y + 0.6, w - 2, 5.4, 1.1), 0.45);
  pen.p(oct(x + 2.6, y + 1.2, w - 3.2, 4.2, 0.9), 0.14, 'none');
  if (round) {
    pen.oval(x + 3.4, y + 3.3, 3.6, 3.6, 0.55);
    pen.oval(x + 3.4, y + 3.3, 3, 3, 0.14, 'none');
  } else pen.p(scoop(x, y, 6.6, 6.6, 0.9), 0.55);
  pen.t(x + (w + 7) / 2, y + 4, label, 1.85);
};
/** The bar over a spell level, with its number in a badge. */
const badgeBar = (pen: Pen, x: number, y: number, w: number, n: number) => {
  pen.p(`M${x + 2} ${y}H${x + w - 2.4}L${x + w} ${y + 1.6}V${y + 4.4}L${x + w - 2.4} ${y + 6}H${x + 2}Z`, 0.45);
  return () => {
    pen.p(`M${x + 1.5} ${y - 0.6}L${x + 4.3} ${y + 1.1}V${y + 4.9}L${x + 1.5} ${y + 6.6}L${x} ${y + 4.9}V${y + 1.1}Z`, 0.5, G);
    pen.t(x + 2.1, y + 4, String(n), 3);
  };
};

const BOX = { x: 5, y: 5, w: 64.2, h: 94.6 };
/** A full-page box and the area inside it for text. */
const bigBox = (pen: Pen, label: string) => {
  bx(pen, BOX.x, BOX.y, BOX.w, BOX.h, label);
  pen.p('M4.5 88Q4.6 98.6 5.8 99.6M69.7 88Q69.6 98.6 68.4 99.6', 0.4, 'none');
};
const INNER = { x: 8.2, y: 7.4, w: 57.8, h: 87.6 };

/* ------------------------------------------------------- character booklet */

function coverPage(char: Character, sheet: Sheet, portrait?: Img): Draw {
  const d = char.details;
  return (pen) => {
    ribbon(pen, 13, 14);
    emblem(pen);
    pen.fit(43.5, 21.8, 46, d.name, 6, { a: 'middle', b: true, min: 2.4 });
    pen.left(14, 30.2, 'CHARACTER NAME');
    header(pen, 34, 22);
    const row = (y: number, cells: [string, string][]) => {
      pen.hr(8, y, 66.2, MUTE, 0.15);
      cells.forEach(([label, value], i) => {
        pen.left(8 + i * 20, y + 2.4, label, 1.95);
        const f = fitText(para(value), 18.4, 5, pen.fonts, 2.6, 1.5);
        const h = f.lines.length * f.size * LEAD;
        pen.lines(f.lines, 8 + i * 20, y - 0.6 - h, f.size);
      });
    };
    row(42.4, [['CLASS & LEVEL', sheet.classLine], ['BACKGROUND', sheet.backgroundLine], ['PLAYER NAME', d.playerName]]);
    row(51.8, [['SPECIES', sheet.speciesLine], ['ALIGNMENT', d.alignment], ['EXP. POINTS', d.xp]]);
    pen.p('M11 59.4L12 58H62.2L63.2 59.4ZM28 59.2Q37.1 56.4 46.2 59.2M11 86.6L12 88H62.2L63.2 86.6ZM28 86.8Q37.1 89.6 46.2 86.8', 0.25);
    bx(pen, 5, 59.4, 64.2, 27.2, 'CHARACTER APPEARANCE');
    if (portrait) pen.image(portrait, 7, 60.6, 60.2, 22);
    [
      [['AGE', d.age], ['HEIGHT', d.height], ['WEIGHT', d.weight]],
      [['EYES', d.eyes], ['SKIN', d.skin], ['HAIR', d.hair]],
    ].forEach((cells, j) =>
      cells.forEach(([label, value], i) => {
        const x = 5.4 + i * 22;
        const y = 93.6 + j * 5.2;
        pen.hr(x, y, x + 19.2);
        pen.left(x, y - 0.6, label, 1.7, { c: MUTE });
        const lw = pen.width(label, 1.7) + 0.8;
        pen.fit(x + lw, y - 0.6, 19.2 - lw, value, 2.4);
      }),
    );
  };
}

function combatPage(sheet: Sheet): Draw {
  return (pen) => {
    panel(pen, 4.6, 4.8, 65, 58.6);
    pen.p('M15 6.4C18.2 8.4 21.6 9 24.2 9V15.6C24.2 20.6 19.6 23.6 15 25.2C10.4 23.6 5.8 20.6 5.8 15.6V9C8.4 9 11.8 8.4 15 6.4Z', 0.55, '#fff', K, { x: 1.4 });
    pen.p('M15 7.6C18 9.2 21 9.8 23.3 9.9V15.6C23.3 19.9 19.2 22.6 15 24.1C10.8 22.6 6.7 19.9 6.7 15.6V9.9C9 9.8 12 9.2 15 7.6Z', 0.16, 'none', K, { x: 1.4 });
    pen.t(16.4, 16.4, String(sheet.ac), 6);
    pen.t(16.4, 20, 'ARMOR', 1.9);
    pen.t(16.4, 22.1, 'CLASS', 1.9);
    bx(pen, 28.6, 7, 18.4, 18, 'INITIATIVE');
    pen.t(37.8, 17.6, signed(sheet.initiative), 6);
    bx(pen, 49.2, 7, 18.4, 18, 'SPEED');
    const [walk, ...modes] = sheet.speed.split(', ');
    pen.fit(58.4, modes.length ? 15.2 : 17.6, 15.6, walk?.replace(/ ft$/, ''), 6, { a: 'middle', b: true });
    modes.slice(0, 2).forEach((m, i) => pen.fit(58.4, 18 + i * 2.1, 15.6, m, 1.9, { a: 'middle' }));
    // Current hit points change the most, so they get the most room (and are left for the player).
    scroll(pen, 6.8, 26.8, 40.2, 20.4, 'CURRENT HIT POINTS');
    scroll(pen, 49.2, 26.8, 18.4, 9.6);
    pen.t(58.4, 32.4, String(sheet.hpMax), 4.4);
    pen.t(58.4, 35.1, 'HP MAXIMUM', 1.75);
    scroll(pen, 49.2, 37.6, 18.4, 9.6);
    pen.t(58.4, 45.9, 'TEMPORARY HP', 1.75);
    bx(pen, 6.8, 48.6, 23.4, 13.2, 'HIT DICE');
    pen.line(18.5, 50.2, 18.5, 57.8, MUTE, 0.16);
    pen.left(8.6, 51.5, 'LEFT', 1.5, { c: MUTE });
    pen.left(19.8, 51.5, 'TOTAL', 1.5, { c: MUTE });
    pen.box(para(sheet.hitDice), 19.6, 52, 9.8, 6, 3, 1.5);
    bx(pen, 32.2, 48.6, 35.4, 13.2, 'DEATH SAVES');
    for (const [l, y] of [['SUCCESSES', 51.7], ['FAILURES', 56]] as const) {
      pen.t(48, y + 0.7, l, 1.75, { a: 'end', b: false });
      pen.hr(51.4, y, 61.8, K, 0.4);
      for (const x of [51.4, 56.6, 61.8]) ring(pen, x, y, 1.6);
    }
    bx(pen, 5, 65, 64.2, 34.6, 'ATTACKS & SPELLCASTING');
    for (const [x, l] of [[7, 'NAME'], [34, 'ATK BONUS'], [47, 'DAMAGE/TYPE']] as const) pen.left(x, 68.2, l, 1.8, { c: MUTE });
    const attacks = attackRows(sheet, 7);
    const rows = Math.max(5, Math.min(9, attacks.length));
    const pitch = 27 / rows;
    const h = pitch - (rows > 6 ? 0.5 : 0.8);
    for (let i = 0; i < rows; i++) {
      const y = 69 + i * pitch;
      for (const [x, w] of [[7, 25.6], [34, 11.6], [47, 20.2]]) pen.p(soft(x, y, w, h, 0.7), 0, '#e6e6e6');
      const a = attacks[i];
      if (!a) continue;
      const z = Math.min(2.5, h * 0.8);
      const base = y + h / 2 + z * 0.34;
      pen.fit(7.8, base, 24, a.name, z, { b: true });
      pen.fit(39.8, base, 10.4, a.bonus, z, { a: 'middle' });
      pen.fit(47.8, base, 18.8, a.damage, z);
    }
  };
}

function skillsPage(sheet: Sheet): Draw {
  return (pen) => {
    panel(pen, 4.6, 4.8, 18.6, 94.8);
    ABILITIES.forEach((ab, i) => {
      const [x, y, w, h] = [6.6, 7 + i * 15.4, 14.6, 13];
      const c = x + w / 2;
      const name = ABILITY_NAMES[ab].toUpperCase();
      pen.p(scoop(x, y, w, h, 1.1), 0.5);
      pen.p(scoop(x + 0.6, y + 0.6, w - 1.2, h - 1.2, 1.1), 0.14, 'none');
      pen.p(`M${x - 0.5} ${y + 5}Q${x - 0.9} ${y + h} ${c - 3.4} ${y + h + 1}M${x + w + 0.5} ${y + 5}Q${x + w + 0.9} ${y + h} ${c + 3.4} ${y + h + 1}`, 0.3, 'none');
      pen.oval(c, y + h - 0.2, 3.7, 1.95, 0.45);
      pen.oval(c, y + h - 0.2, 3.1, 1.45, 0.12, 'none');
      pen.t(c, y + 3.1, name, name.length > 10 ? 1.75 : 1.9);
      pen.t(c, y + 9, signed(sheet.abilities[ab].mod), 5.4);
      pen.t(c, y + h + 0.6, String(sheet.abilities[ab].score), 2.4);
    });
    labelled(pen, 25, 5, 21.4, 'INSPIRATION');
    labelled(pen, 47.8, 5, 21.4, 'PROF. BONUS', true);
    pen.t(51.2, 9.4, signed(sheet.profBonus), 3.2);
    /** Circle, value on a line, name. Expertise gets a second ring around the circle. */
    const prof = (x: number, y: number, name: string, value: number, on: boolean, w: number, small = '', expert = false) => {
      ring(pen, x, y - 0.8, 0.95, on);
      if (expert) pen.oval(x, y - 0.8, 1.35, 1.35, 0.2, 'none');
      pen.hr(x + 1.8, y, x + 1.8 + w);
      pen.t(x + 1.8 + w / 2, y - 0.4, signed(value), 2.4);
      pen.left(x + 2.6 + w, y, name, 2.45);
      if (small) pen.left(x + 2.6 + w + pen.width(name, 2.45) + 0.7, y, `(${small})`, 2.45, { c: MUTE });
    };
    bx(pen, 25, 13.6, 44.2, 15.6, 'SAVING THROWS');
    ABILITIES.forEach((ab, i) => prof(i < 3 ? 27.8 : 49.6, 17.4 + (i % 3) * 3.4, ABILITY_NAMES[ab], sheet.saves[ab].value, sheet.saves[ab].prof, 3.4));
    bx(pen, 25, 30.4, 44.2, 60.6, 'SKILLS');
    [...SKILLS]
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((k, i) => {
        const s = sheet.skills.find((x) => x.name === k.name);
        prof(28.2, 34 + i * 3.08, titleCase(k.name).replace(' Of ', ' of '), s?.value ?? 0, !!s?.prof, 4.8, titleCase(k.ability), !!s?.expertise);
      });
    labelled(pen, 25, 92.6, 44.2, 'PASSIVE WISDOM (PERCEPTION)', true);
    pen.t(28.4, 97, String(sheet.passivePerception), 3.2);
  };
}

function personPage(char: Character, sheet: Sheet): Draw {
  const d = char.details;
  const p = sheet.profs;
  return (pen) => {
    panel(pen, 4.6, 4.8, 65, 62.4);
    for (const [label, y, h, text] of [['PERSONALITY TRAITS', 6.8, 15.6, d.personality], ['IDEALS', 23.4, 13.2, d.ideals], ['BONDS', 37.6, 13.2, d.bonds], ['FLAWS', 51.8, 13.4, d.flaws]] as const) {
      scroll(pen, 6.8, y, 60.8, h, label);
      pen.box(para(text), 9.2, y + 0.8, 56, h - 4.6, 2.4);
    }
    bx(pen, 5, 69.2, 64.2, 30.4, 'OTHER PROFICIENCIES & LANGUAGES');
    const blocks = ([['Armor', p.armor], ['Weapons', p.weapons], ['Tools', p.tools], ['Languages', p.languages]] as const).filter(([, l]) => l.length).map(([k, l]) => labelRun(k, l.join(', ')));
    pen.box(blocks, 8, 70.4, 58.2, 25, 2.5);
    pen.p('M5 68.4V100.2M69.2 68.4V100.2', 0.7, 'none');
  };
}

/** A page that's one big box of text. */
const textPage = (label: string, blocks: Run[][], max = 2.6): Draw => (pen) => {
  bigBox(pen, label);
  pen.box(blocks, INNER.x, INNER.y, INNER.w, INNER.h, max);
};

/** A spell level: its bar, then lines for spells (with a circle for prepared), in `cols` columns. */
function spellLevel(pen: Pen, sheet: Sheet, x: number, y: number, w: number, n: number, lines: number, gap: number, spells: SpellLine[], cols = 1) {
  const split = n ? x + w * 0.42 : x + 5.4;
  const badge = badgeBar(pen, x, y, w, n);
  pen.p(`M${split} ${y}L${split + 1.5} ${y + 3}L${split} ${y + 6}`, 0.3, 'none');
  pen.p(soft(split + 2.2, y + 0.7, x + w - 0.9 - split - 2.2, 4.6, 2.3), 0.16, 'none');
  badge();
  if (!n) pen.t((split + 2.2 + x + w) / 2, y + 3.75, 'CANTRIPS');
  else {
    const pact = sheet.pact?.level === n ? sheet.pact.count : 0;
    const total = (sheet.slots[n - 1] ?? 0) + pact;
    if (total) pen.fit((x + 4.3 + split) / 2, y + 4.1, split - x - 5, pact ? `${total} (pact)` : total, 3, { a: 'middle', b: true });
  }
  const room = lines * cols;
  const shown = spells.length > room ? [...spells.slice(0, room - 1), { name: `+ ${spells.length - room + 1} more`, prepared: false, concentration: false, ritual: false }] : spells;
  const cw = (w - 0.2) / cols;
  for (let c = 0; c < cols; c++)
    for (let i = 0; i < lines; i++) {
      const s = shown[c * lines + i];
      const cx = x + c * cw;
      const ly = y + 6.6 + (i + 1) * gap;
      pen.hr(cx + (n ? 3 : 0.4), ly, cx + cw - (cols > 1 ? 1 : 0), K, 0.16);
      if (n) ring(pen, cx + 1.2, ly - 0.7, Math.min(0.85, gap * 0.36), s?.prepared);
      const off = n ? 3.2 : 0.8;
      if (s) pen.fit(cx + off, ly - 0.6, cw - off - 0.8, s.name, Math.min(2.5, gap * 0.72), { min: 1.2 });
    }
}

function castingPage(sheet: Sheet, spells: Map<number, SpellLine[]>): Draw {
  const sc = sheet.spellcasting;
  const list = (n: number) => spells.get(n) ?? [];
  const cols = (n: number) => Math.max(1, Math.min(3, Math.ceil(list(n).length / 4)));
  return (pen) => {
    ribbon(pen, 9, 11);
    pen.fit(40, 16, 52, sc.map((c) => c.name).join(' / ') || 'Innate', 4.6, { a: 'middle', b: true, min: 2 });
    pen.left(14, 23.2, 'SPELLCASTING CLASS');
    header(pen, 27.4, 15.6);
    panel(pen, 7.4, 28.8, 59.4, 12.8);
    const values = [sc.map((c) => c.ability.toUpperCase()), sc.map((c) => String(c.dc)), sc.map((c) => signed(c.attack))];
    ['ABILITY', 'SAVE DC', 'ATTACK BONUS'].forEach((l, i) => {
      pen.p(oct(8.6 + i * 20, 29.6, 17, 8.4, 1.8), 0.5);
      pen.p(oct(9.2 + i * 20, 30.2, 15.8, 7.2, 1.5), 0.16, 'none');
      pen.fit(17.1 + i * 20, 35.2, 14.6, values[i].join(' / '), 4, { a: 'middle', b: true });
      pen.t(17.1 + i * 20, 40.6, l, 1.95);
    });
    spellLevel(pen, sheet, 5.4, 46.4, 63.6, 0, 4, 4.5, list(0), cols(0));
    pen.left(34, 75.2, 'SLOTS EXPENDED', 1.6, { c: MUTE });
    pen.left(11, 75.2, 'SLOTS TOTAL', 1.6, { c: MUTE });
    spellLevel(pen, sheet, 5.4, 76, 63.6, 1, 4, 4.2, list(1), cols(1));
  };
}

function spellListPage(sheet: Sheet, spells: Map<number, SpellLine[]>): Draw {
  return (pen) => {
    /** A column of spell levels. Levels with many spells take lines from the others, then lines get closer together. */
    const column = (x: number, w: number, levels: [number, number][], gap: number) => {
      const area = 94.6 - levels.length * 9.1;
      const count = (n: number) => spells.get(n)?.length ?? 0;
      const lines = levels.map(([n, c]) => Math.max(c, count(n)));
      const total = () => lines.reduce((a, b) => a + b, 0);
      while (total() * gap > area + 2) {
        const spare = lines.map((l, i) => l - Math.max(1, count(levels[i][0])));
        const i = spare.indexOf(Math.max(...spare));
        if (spare[i] <= 0) break;
        lines[i]--;
      }
      const g = Math.max(2.3, Math.min(gap, (area + 2) / total()));
      // Past the closest spacing, the longest lists end in "+ 3 more".
      while (total() * g > area + 2.1) lines[lines.indexOf(Math.max(...lines))]--;
      let y = 6;
      levels.forEach(([n], i) => {
        spellLevel(pen, sheet, x, y, w, n, lines[i], g, spells.get(n) ?? []);
        y += 9.1 + lines[i] * g;
      });
    };
    column(5.2, 31, [[2, 5], [3, 5], [4, 4]], 4.9);
    column(38.4, 30.8, [[5, 3], [6, 2], [7, 2], [8, 2], [9, 2]], 4.6);
  };
}

function gearPage(char: Character, sheet: Sheet): Draw {
  return (pen) => {
    bx(pen, 6.8, 5, 62.4, 62, 'EQUIPMENT');
    (['cp', 'sp', 'ep', 'gp', 'pp'] as const).forEach((c, i) => {
      const y = 9 + i * 8.6;
      pen.p(`M4.8 ${y + 1}H9V${y + 5.4}H4.8Z`, 0.35);
      pen.t(6.6, y + 3.95, c.toUpperCase(), 1.8, { c: '#666' });
      pen.p(oct(8.4, y, 13, 6.4, 1.8), 0.5);
      pen.p(oct(9, y + 0.6, 11.8, 5.2, 1.5), 0.15, 'none');
      if (sheet.coins[c]) pen.fit(14.9, y + 4.4, 10.6, sheet.coins[c], 3.2, { a: 'middle' });
    });
    pen.left(9.6, 56, 'Attuned', 2, { c: MUTE });
    for (const x of [18.4, 21.4, 24.4]) ring(pen, x, 55.3, 1.05);
    const items = sheet.inventory.map((i): Run[] => [{ t: i.qty > 1 ? `${i.name} (${i.qty})` : i.name }]);
    const cols = items.length > 15 ? 2 : 1;
    const w = (42.6 - (cols - 1) * 1.5) / cols;
    const per = Math.ceil(items.length / cols);
    for (let c = 0; c < cols; c++) pen.box(items.slice(c * per, (c + 1) * per), 23.6 + c * (w + 1.5), 7, w, cols > 1 || items.length > 12 ? 46 : 55, 2.5, 1.5);
    bx(pen, 5, 69.4, 64.2, 30.2, 'TREASURE');
    pen.box(para(char.details.notes), 8, 70.6, 58.2, 25, 2.4);
  };
}

export function classicBooklet(char: Character, sheet: Sheet, portrait: Img | undefined, insert: boolean): Draw[] {
  const spells = spellLines(sheet);
  const f = featureBlocks(sheet);
  const caster = sheet.spellcasting.length > 0 || spells.size > 0;
  return [
    coverPage(char, sheet, portrait),
    combatPage(sheet),
    skillsPage(sheet),
    personPage(char, sheet),
    textPage('FEATURES & TRAITS', insert || !caster ? f.main : [...f.main, ...f.more]),
    // Without spells, those two pages are for more features and notes.
    caster ? castingPage(sheet, spells) : textPage('ADDITIONAL FEATURES & TRAITS', f.more),
    caster ? spellListPage(sheet, spells) : textPage('NOTES', []),
    gearPage(char, sheet),
  ];
}

export function classicInsert(char: Character, sheet: Sheet, fonts: Fonts): Draw[] {
  const d = char.details;
  // A long backstory runs on at the top of the notes page.
  const story = fitText(para(d.backstory), INNER.w, INNER.h, fonts, 2.6, 1.8);
  return [
    (pen) => {
      bigBox(pen, 'CHARACTER BACKSTORY');
      pen.lines(story.lines, INNER.x, INNER.y, story.size);
    },
    (pen) => {
      bigBox(pen, 'ALLIES & ORGANIZATIONS');
      panel(pen, 38.6, 8, 28, 32.4);
      bx(pen, 40.6, 10, 24, 25.6);
      pen.t(52.6, 38.9, 'SYMBOL');
      pen.fit(INNER.x, 11, 29, d.faction, 3, { b: true });
      pen.box(para(d.allies), INNER.x, 41.5, INNER.w, 53.5, 2.6);
    },
    textPage('ADDITIONAL FEATURES & TRAITS', sheet.spellcasting.length || sheet.alwaysSpells.length ? featureBlocks(sheet).more : []),
    (pen) => {
      bigBox(pen, 'NOTES');
      pen.lines(splitLines(story.rest, story.size, INNER.h)[0] ?? [], INNER.x, INNER.y, story.size);
    },
  ];
}

/* --------------------------------------------------- features & spells */

export function classicDetails(char: Character): DetailStyle {
  return {
    sizes: [2.05, 1.98, 1.92],
    x: INNER.x,
    w: INNER.w,
    top: 8,
    bottom: 95.2,
    nameSize: 2.8,
    labels: { features: 'FEATURES & TRAITS', spells: 'SPELLS' },
    group: {
      h: 6.2,
      draw: (pen, y, title) => {
        pen.p(oct(INNER.x - 0.6, y, INNER.w + 1.2, 5, 1.1), 0.45, G);
        pen.p(oct(INNER.x, y + 0.6, INNER.w, 3.8, 0.9), 0.14, 'none', '#fff');
        pen.fit(INNER.x + INNER.w / 2, y + 3.3, INNER.w - 4, title.toUpperCase(), 2.1, { a: 'middle', b: true });
      },
    },
    level: {
      h: 7.6,
      draw: (pen, y, level, slots) => {
        badgeBar(pen, INNER.x - 1, y, INNER.w + 2, level)();
        pen.t(INNER.x + INNER.w / 2, y + 3.75, level === 0 ? 'CANTRIPS' : `LEVEL ${level} SPELLS`, 2.2);
        if (level && slots) pen.t(INNER.x + INNER.w - 2, y + 3.7, `${slots} slot${slots > 1 ? 's' : ''}`, 1.8, { a: 'end', b: false });
      },
    },
    frame: (pen, label, pageNo) => {
      bigBox(pen, label);
      pen.t(65.4, 98, String(pageNo), 1.9, { a: 'end', b: false, c: '#666' });
    },
    cover: (pen, c) => {
      ribbon(pen, 13, 14);
      emblem(pen);
      pen.fit(43.5, 21.8, 46, char.details.name || 'Adventurer', 6, { a: 'middle', b: true, min: 2.4 });
      pen.left(14, 30.2, c.labels.length > 1 ? 'FEATURES, TRAITS & SPELLS' : c.labels[0]);
      if (c.total > 1) pen.t(68, 30.2, `BOOKLET ${c.index} OF ${c.total}`, 2, { a: 'end', b: false });
      bx(pen, 5, 34, 64.2, 65.6, 'CONTENTS');
      c.contents(INNER.x, 37.6, INNER.w, 59);
    },
    notes: textPage('NOTES', []),
  };
}
