/**
 * The features & spells booklet: A5 pages on A4 paper, printed on both sides, folded once and stapled in the fold.
 * It's drawn in the style of the character sheet, whose artwork is on the cover and over the spells.
 * Everything is in points on a page with y growing downward.
 */
import { Duplex, type PDFDocument, type PDFEmbeddedPage, type PDFPage, clip, closePath, concatTransformationMatrix, endPath, lineTo, moveTo, popGraphicsState, pushGraphicsState, rectangle, setLineCap, setLineJoin } from 'pdf-lib';
import type { Character } from '../model/character';
import type { Sheet } from '../rules/derive';
import { type Fonts, type Line, pdfSafe, wrap } from './pdfText';
import { K, LEAD, Pen } from './pocket/pen';
import { type Block, type RefSpell, type Reference, type Run, buildReference } from './reference';

/** A4 on its side, and the half of it that is one page. */
const PAPER = { w: 841.89, h: 595.28 };
const W = PAPER.w / 2;
const H = PAPER.h;
/** The sheet's page, and the strip of artwork at its top. */
const SHEET = { w: 612, h: 792, strip: 117 };

const EDGE = 20;
const PAD = 11;
const GAP = 16;
const TOP = EDGE + PAD;
const BOTTOM = H - EDGE - 18;
const FULL = W - (EDGE + PAD) * 2;
const COL = (FULL - GAP) / 2;
const COLS = [EDGE + PAD, EDGE + PAD + COL + GAP];

const GREY = '#666';
const SOFT = '#999';
const FAINT = '#c8c8c8';

/** Text sizes to try, largest first; a smaller one is used when it saves a sheet of paper. */
const SIZES = [9.4, 9, 8.6, 8.3, 8];
/** An entry up to this height stays in one piece; a longer one may run on in the next column. */
const WHOLE = 190;

type Op = (pen: Pen, page: PDFPage) => void;
interface Page {
  label: string;
  /** Where its frame starts: lower when there's artwork over it. */
  top: number;
  ops: Op[];
}
/** One line of an entry, or a part that's drawn in one go. */
interface Row {
  h: number;
  draw?: (pen: Pen, x: number, y: number) => void;
  /** Part of a heading: never the last one in a column. */
  heads?: boolean;
  /** A paragraph's first line, or the one before its last: the next line stays with it. */
  tied?: boolean;
}
interface Entry {
  name: string;
  /** The heading over the entries that start here: with its name for the contents. */
  group?: { title: string; rows: Row[] };
  rows: Row[];
}

const oct = (x: number, y: number, w: number, h: number, q: number) => `M${x + q} ${y}H${x + w - q}L${x + w} ${y + q}V${y + h - q}L${x + w - q} ${y + h}H${x + q}L${x} ${y + h - q}V${y + q}Z`;
const round = (x: number, y: number, w: number, h: number, q: number) => `M${x + q} ${y}H${x + w - q}Q${x + w} ${y} ${x + w} ${y + q}V${y + h - q}Q${x + w} ${y + h} ${x + w - q} ${y + h}H${x + q}Q${x} ${y + h} ${x} ${y + h - q}V${y + q}Q${x} ${y} ${x + q} ${y}Z`;

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

/* ------------------------------------------------------------------ entries */

const space = (h: number): Row => ({ h });

function textRows(runs: Run[], fonts: Fonts, size: number, o: { indent?: number; bullet?: boolean; heads?: boolean; width?: number } = {}): Row[] {
  const indent = o.indent ?? 0;
  return wrap(runs, (o.width ?? COL) - indent, size, fonts).map((ln: Line, i, all) => ({
    h: size * LEAD,
    heads: o.heads,
    tied: i < all.length - 1 && (!i || i === all.length - 2),
    draw: (pen, x, y) => {
      if (o.bullet && !i) pen.oval(x + indent - 5, y + size * (LEAD - 0.6), 1.2, 1.2, 0, K);
      pen.lines([ln], x + indent, y, size);
    },
  }));
}

const blockRows = (blocks: Block[], fonts: Fonts, size: number): Row[] =>
  blocks.flatMap((b) => [...textRows(b.heading ? b.runs.map((r) => ({ ...r, b: true })) : b.runs, fonts, size, { indent: (b.indent ?? 0) * 8, bullet: b.bullet, heads: b.heading }), space(size * 0.32)]);

/** A name with a line under it, and small words at the right end ("3rd level", "Ritual"). */
function titleRows(name: string, tag: string, fonts: Fonts): Row[] {
  const size = 10.6;
  const small = 6.4;
  const right = tag ? fonts.bold.widthOfTextAtSize(pdfSafe(tag), small) + 8 : 0;
  const lines = wrap([{ t: name, b: true }], COL - right, size, fonts);
  return lines.map((ln, i) => ({
    h: size * LEAD + (i === lines.length - 1 ? 3.4 : 0),
    heads: true,
    draw: (pen, x, y) => {
      pen.lines([ln], x, y, size);
      if (tag && !i) pen.t(x + COL, y + size * LEAD - 3.2, tag, small, { a: 'end', c: GREY });
      if (i === lines.length - 1) pen.hr(x, y + size * LEAD + 0.4, x + COL, K, 0.7);
    },
  }));
}

function groupRows(title: string): Row[] {
  return [
    {
      h: 16,
      heads: true,
      draw: (pen, x, y) => {
        pen.fit(x, y + 8, COL, title.toUpperCase(), 7.4, { b: true, min: 5 });
        pen.hr(x, y + 11, x + COL, K, 1.4);
      },
    },
  ];
}

/** The bar over a spell level, as on the sheet: its number, the slots you have and a box to tick for each. */
function levelRow(level: number, slots: number, pact = 0): Row {
  const s = COL / 330;
  const n = slots + pact;
  const down = n ? 9 : 0;
  return {
    h: (36 + down) * s + 6,
    heads: true,
    draw: (pen, x, y) => {
      const at = { x, y: y + down * s, s };
      const path = (d: string, w: number, fill = '#fff') => pen.p(d, w, fill, K, at);
      const mid = y + (down + 19) * s;
      path('M2,3 L21,3 L27,19 L21,35 L2,35 Z', 1.8);
      path('M5,6 L19,6 L24,19 L19,32 L5,32 Z', 0.8, 'none');
      pen.t(x + 13 * s, mid + 3.8, String(level), 11);
      if (!n) {
        path('M30,6 L318,6 L327,19 L318,32 L30,32 L36,19 Z', 1.6);
        path('M34,9 L316,9 L323,19 L316,29 L34,29 L39,19 Z', 0.7, 'none');
        pen.t(x + 178 * s, mid + 2.6, level ? `LEVEL ${level} SPELLS` : 'CANTRIPS', 7.4);
        return;
      }
      path('M30,6 L100,6 L109,19 L100,32 L30,32 L36,19 Z', 1.6);
      path('M34,9 L98,9 L105,19 L98,29 L34,29 L39,19 Z', 0.7, 'none');
      path('M108,6 L318,6 L327,19 L318,32 L108,32 L117,19 Z', 1.6);
      path('M112,9 L316,9 L323,19 L316,29 L112,29 L120,19 Z', 0.7, 'none');
      pen.t(x + 70 * s, mid + 3.3, pact && slots ? `${slots}+${pact}P` : String(n), 9.4);
      const box = 7.4;
      for (let i = 0; i < n; i++) pen.p(`M${x + 132 * s + i * 11.4} ${mid - box / 2}h${box}v${box}h-${box}Z`, 0.7);
      pen.t(x + 34 * s, y + 2.6, 'SLOTS TOTAL', 4.8, { a: 'start', b: false, c: GREY });
      pen.t(x + 112 * s, y + 2.6, 'SLOTS EXPENDED', 4.8, { a: 'start', b: false, c: GREY });
    },
  };
}

function spellRows(sp: RefSpell, fonts: Fonts, size: number): Row[] {
  const source = `${sp.source}${sp.page ? ` p. ${sp.page}` : ''}`;
  const small = size - 0.6;
  const side = fonts.reg.widthOfTextAtSize(pdfSafe(source), 5.6) + 6;
  const kind = textRows([{ t: `${sp.level ? `Level ${sp.level} ${sp.school}` : `${sp.school} cantrip`} · ${sp.from}`, i: true }], fonts, small, { width: COL - side, heads: true });
  const { draw } = kind[0];
  kind[0].draw = (pen, x, y) => {
    draw!(pen, x, y);
    pen.t(x + COL, y + small * (LEAD - 0.3), source, 5.6, { a: 'end', b: false, c: GREY });
  };
  const facts: [string, string][] = [
    ['Casting Time', sp.castingTime],
    ['Range', sp.range],
    ['Components', sp.components],
    ['Duration', sp.duration],
  ];
  return [
    ...titleRows(sp.name, [sp.concentration && 'CONCENTRATION', sp.ritual && 'RITUAL'].filter(Boolean).join('   '), fonts),
    ...kind,
    ...facts.filter(([, v]) => v).flatMap(([l, v]) => textRows([{ t: `${l}: `, b: true }, { t: v }], fonts, small, { heads: true })),
    { ...space(size * 0.45), heads: true },
    ...blockRows(sp.blocks, fonts, size),
  ];
}

const featureEntries = (ref: Reference, fonts: Fonts, size: number): Entry[] =>
  ref.featureGroups.flatMap((g) =>
    g.items.map((it, i) => ({
      name: it.name,
      group: i ? undefined : { title: g.title, rows: groupRows(g.title) },
      rows: [...titleRows(it.name, it.level ? `${ordinal(it.level).toUpperCase()} LEVEL` : '', fonts), ...blockRows(it.blocks, fonts, size)],
    })),
  );

const spellEntries = (ref: Reference, fonts: Fonts, size: number): Entry[] =>
  ref.spellLevels.flatMap((lv) =>
    lv.items.map((sp, i) => ({
      name: sp.name,
      group: i ? undefined : { title: lv.level ? `Level ${lv.level} spells` : 'Cantrips', rows: [levelRow(lv.level, lv.slots, lv.pact)] },
      rows: spellRows(sp, fonts, size),
    })),
  );

/* -------------------------------------------------------------------- pages */

/** What starts on which page, for the contents. A row without a page is a heading. */
interface Listed {
  text: string;
  page?: number;
}

const height = (rows: Row[]) => rows.reduce((h, r) => h + r.h, 0);

/** Fills pages of two columns with the entries. `first`: where the frame starts on the first page. */
function flow(entries: Entry[], label: string, first: number): { pages: Page[]; listed: Listed[] } {
  const pages: Page[] = [{ label, top: first, ops: [] }];
  const listed: Listed[] = [];
  let col = 0;
  let y = first + PAD;
  const page = () => pages[pages.length - 1];
  const start = () => page().top + PAD;
  const next = () => {
    if (col) pages.push({ label, top: EDGE, ops: [] });
    col = col ? 0 : 1;
    y = start();
  };
  const put = (rows: Row[]) => {
    for (const r of rows) {
      const { draw } = r;
      const [x, at] = [COLS[col], y];
      if (draw) page().ops.push((pen) => draw(pen, x, at));
      y += r.h;
    }
  };
  for (const e of entries) {
    let rows = [...(e.group?.rows ?? []), ...e.rows];
    if (y > start()) y += e.group ? 9 : 4;
    const whole = height(rows);
    if (y + whole > BOTTOM && whole <= WHOLE) next();
    /** How many rows go in this column: at least two lines after the headings, and two or more left for the next. */
    const fit = () => {
      let n = 0;
      for (let h = y; n < rows.length && h + rows[n].h <= BOTTOM; n++) h += rows[n].h;
      if (n === rows.length) return n;
      const lines = (from: number, to: number) => rows.slice(from, to).filter((r) => r.draw && !r.heads).length;
      while (n && (rows[n - 1].heads || rows[n - 1].tied || lines(n, rows.length) < 2)) n--;
      return lines(0, n) < 2 ? 0 : n;
    };
    let n = fit();
    if (!n && y > start()) {
      next();
      n = fit();
    }
    if (e.group) listed.push({ text: e.group.title });
    listed.push({ text: e.name, page: pages.length - 1 });
    for (;;) {
      put(rows.slice(0, n || 1));
      rows = rows.slice(n || 1);
      if (!rows.length) break;
      next();
      // No space at the top of a column.
      while (rows.length && !rows[0].draw) rows = rows.slice(1);
      n = fit();
    }
  }
  return { pages, listed };
}

const CONTENTS_TOP = 239;

/** The contents, on the cover and as many pages after it as they need. `firstPage`: the number of the page a part starts on, by how many pages the contents take. */
function contents(listed: (Listed & { part: number })[], label: string, firstPage: (contentPages: number, part: number) => number): Page[] {
  const LEAST = 11;
  const room = (top: number) => BOTTOM - top - PAD;
  // One list when it's short enough, two side by side when it isn't.
  const one = listed.length * 12 <= room(CONTENTS_TOP);
  const pages: Page[] = [];
  const spots: { page: number; col: number; row: number }[] = [];
  let longest = 0;
  for (let at = 0; at < listed.length; ) {
    const top = pages.length ? EDGE : CONTENTS_TOP;
    const most = Math.floor(room(top) / LEAST);
    const list = listed.slice(at, at + (one ? most : most * 2 - 1));
    let half = one ? list.length : Math.ceil(list.length / 2);
    // A heading isn't left behind at the end of a column.
    if (list[half - 1].page === undefined) half += half < most ? 1 : -1;
    list.forEach((_, i) => spots.push(i < half ? { page: pages.length, col: 0, row: i } : { page: pages.length, col: 1, row: i - half }));
    longest = Math.max(longest, half / room(top), (list.length - half) / room(top));
    pages.push({ label, top, ops: [] });
    at += list.length;
  }
  const lead = Math.min(17, 1 / longest);
  const size = Math.min(10.5, lead * 0.78);
  const width = one ? FULL : COL;
  listed.forEach((l, i) => {
    const { page, col, row } = spots[i];
    const x = COLS[col];
    const y = pages[page].top + PAD + (row + 0.74) * lead;
    pages[page].ops.push((pen) => {
      if (l.page === undefined) return pen.fit(x, y, width, l.text, size, { b: true, min: 5 });
      const no = String(firstPage(pages.length, l.part) + l.page);
      const right = pen.width(no, size) + 4;
      pen.fit(x + 8, y, width - 8 - right, l.text, size, { min: 6 });
      pen.t(x + width, y, no, size, { a: 'end', b: false });
      const from = x + 8 + Math.min(width - 8 - right, pen.width(l.text, size)) + 4;
      if (from < x + width - right - 6) pen.line(from, y - 0.4, x + width - right, y - 0.4, SOFT, 0.5, [0.5, 2.4]);
    });
  });
  return pages;
}

/* ------------------------------------------------------------------ artwork */

/** Something from the sheet's own artwork: drawn at `k` times its size, its top left corner at x, y; `shape` cuts it out (in the sheet's points). */
function artwork(page: PDFPage, art: PDFEmbeddedPage, x: number, y: number, k: number, shape?: [number, number][]) {
  page.pushOperators(pushGraphicsState());
  if (shape) page.pushOperators(...shape.map(([u, v], i) => (i ? lineTo : moveTo)(x + u * k, H - y - v * k)), closePath(), clip(), endPath());
  page.drawPage(art, { x, y: H - y - SHEET.strip * k, width: SHEET.w * k, height: SHEET.strip * k });
  page.pushOperators(popGraphicsState());
}

/** The left half of the sheet's first strip, with the ribbon ending at its bracket and the brush strokes behind it running out. */
const RIBBON: [number, number][] = [
  [0, 0], [262, 0], [262, 16], [274, 18.5], [266, 20.5], [281, 23], [265, 25.5], [277, 28.5], [268, 30], [272, 32.5], [261.2, 33.5],
  [261.2, 106.5], [270, 107.5], [265, 109], [279, 110.5], [262, 112.5], [262, 117], [0, 117],
];

/** A value from the sheet, at the spot of the box it has there. */
function boxed(pen: Pen, text: string, art: { x: number; y: number; k: number }, box: { x: number; y: number; w: number; h: number }, max: number, center = false) {
  let size = max * art.k;
  while (size > 6 && pen.width(text, size) > (box.w - 4) * art.k) size -= 0.25;
  const base = art.y + (SHEET.h - box.y) * art.k - Math.max(2 * art.k, (box.h * art.k - size) / 2) - size * 0.08;
  pen.fit(art.x + (box.x + (center ? box.w / 2 : 2)) * art.k, base, (box.w - 4) * art.k, text, size, { a: center ? 'middle' : 'start', min: 5 });
}

function cover(art: PDFEmbeddedPage, char: Character, sheet: Sheet): Op {
  return (pen, page) => {
    const at = { x: -14, y: -4, k: 1.55 };
    artwork(page, art, at.x, at.y, at.k, RIBBON);
    boxed(pen, char.details.name, at, { x: 48, y: 710, w: 173, h: 21 }, 15);
    const field = (x: number, y: number, w: number, label: string, value: string) => {
      pen.fit(x, y, w, value, 10.5, { min: 5 });
      pen.hr(x, y + 3, x + w, SOFT, 0.5);
      pen.left(x, y + 10, label, 6);
    };
    field(COLS[0], 196, FULL, 'CLASS & LEVEL', sheet.classLine);
    field(COLS[0], 220, COL, 'SPECIES', sheet.speciesLine);
    field(COLS[1], 220, COL, 'BACKGROUND', sheet.backgroundLine);
  };
}

const SPELLS_K = 0.665;
const SPELLS_TOP = 90;
function spellStrip(art: PDFEmbeddedPage, sc: NonNullable<Reference['spellcasting']>): Op {
  return (pen, page) => {
    const at = { x: (W - SHEET.w * SPELLS_K) / 2, y: 6, k: SPELLS_K };
    artwork(page, art, at.x, at.y, at.k);
    boxed(pen, sc.className, at, { x: 48, y: 706, w: 208, h: 21 }, 17);
    boxed(pen, sc.ability, at, { x: 284, y: 711, w: 65, h: 24 }, 17, true);
    boxed(pen, sc.dc, at, { x: 384, y: 711, w: 65, h: 24 }, 17, true);
    boxed(pen, sc.attack, at, { x: 488, y: 711, w: 65, h: 24 }, 17, true);
  };
}

/** The sheet's box: cut corners outside, a fine rounded line inside, its name at the bottom. */
function frame(pen: Pen, top: number, label: string, divided: boolean) {
  const [w, h] = [W - EDGE * 2, H - EDGE - top];
  pen.p(oct(EDGE, top, w, h, 8), 1.3);
  pen.p(round(EDGE + 3.4, top + 3.4, w - 6.8, h - 6.8, 5), 0.6, 'none');
  if (divided) pen.line(W / 2, top + PAD, W / 2, BOTTOM, FAINT, 0.5);
  pen.t(W / 2, H - EDGE - 7.5, label, 6.6);
}

const NOTES: Page = {
  label: 'NOTES',
  top: EDGE,
  ops: [(pen) => { for (let y = TOP + 18; y < BOTTOM; y += 19) pen.hr(COLS[0], y, COLS[0] + FULL, SOFT, 0.4); }],
};

/* -------------------------------------------------------------------- paper */

/** Two pages side by side on each side of the paper, in the order that's right once the stack is folded: 8 and 1, 2 and 7, 6 and 3, 4 and 5. */
export function sides(pages: number): [number, number][] {
  return Array.from({ length: pages / 2 }, (_, i) => (i % 2 ? [i + 1, pages - i] : [pages - i, i + 1]));
}

/** `template`: the pages of the character sheet. Adds nothing if there are no features or spells. */
export async function addBooklet(doc: PDFDocument, template: PDFPage[], fonts: Fonts, sheet: Sheet, char: Character): Promise<void> {
  const ref = buildReference(sheet);
  if (!ref.featureGroups.length && !ref.spellLevels.length) return;
  const strip = { left: 0, bottom: SHEET.h - SHEET.strip, right: SHEET.w, top: SHEET.h };
  const spellArt = ref.spellLevels.length && template[2] ? await doc.embedPage(template[2], strip) : undefined;

  const make = (size: number): Page[] => {
    const parts = [
      ref.featureGroups.length ? flow(featureEntries(ref, fonts, size), 'FEATURES, TRAITS & FEATS', EDGE) : undefined,
      ref.spellLevels.length ? flow(spellEntries(ref, fonts, size), 'SPELLS', spellArt ? SPELLS_TOP : EDGE) : undefined,
    ].filter((p) => p !== undefined);
    if (spellArt) parts[parts.length - 1].pages[0].ops.push(spellStrip(spellArt, ref.spellcasting!));
    const listed = parts.flatMap((p, part) => p.listed.map((l) => ({ ...l, part })));
    const front = contents(listed, 'CONTENTS', (n, part) => n + 1 + (part ? parts[0].pages.length : 0));
    return [...front, ...parts.flatMap((p) => p.pages)];
  };
  const papers = (p: Page[]) => Math.ceil(p.length / 4);
  const tries = SIZES.map(make);
  const pages = tries.find((t) => papers(t) === papers(tries[tries.length - 1]))!;
  const divided = new Set(pages.filter((p) => p.label !== 'CONTENTS'));
  pages[0].ops.push(cover(await doc.embedPage(template[0], strip), char, sheet));
  while (pages.length % 4) pages.push(NOTES);

  for (const side of sides(pages.length)) {
    const paper = doc.addPage([PAPER.w, PAPER.h]);
    side.forEach((no, i) => {
      const p = pages[no - 1];
      paper.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, 0, 1, i * W, 0), rectangle(0, 0, W, H), clip(), endPath(), setLineJoin(1), setLineCap(0));
      const pen = new Pen(paper, fonts, H);
      frame(pen, p.top, p.label, divided.has(p));
      p.ops.forEach((op) => op(pen, paper));
      // The number is at the outer corner, away from the fold.
      if (no > 1) pen.t(i ? W - EDGE - PAD : EDGE + PAD, H - EDGE - 7.2, String(no), 8, { a: i ? 'end' : 'start' });
      paper.pushOperators(popGraphicsState());
    });
  }
  // Print windows that look at it set themselves to both sides, turned over the short edge.
  doc.catalog.getOrCreateViewerPreferences().setDuplex(Duplex.DuplexFlipShortEdge);
}
