/** The pocket sheet's extra booklets: what matters in play of every feature, and the full text of every spell. */
import { titleCase } from '../../data/util';
import { type Fonts, type Line, wrap } from '../pdfReference';
import type { Reference, Run } from '../reference';
import { type Draw, K, LEAD, MUTE, type Pen } from './pen';

interface DetailPage {
  label: string;
  ops: Draw[];
  /** What starts on this page, for the contents. */
  starts: string[];
}

/** How a design draws the features & spells booklets. */
export interface DetailStyle {
  /** Text sizes to try, largest first; a smaller one is used when it saves a sheet of paper. */
  sizes: number[];
  x: number;
  w: number;
  top: number;
  bottom: number;
  nameSize: number;
  labels: { features: string; spells: string };
  /** A heading over a group of features, and its height. */
  group: { h: number; draw: (pen: Pen, y: number, title: string) => void };
  /** A heading over a spell level, and its height. */
  level: { h: number; draw: (pen: Pen, y: number, level: number, slots: number) => void };
  /** Everything on a page besides the text. */
  frame: (pen: Pen, label: string, pageNo: number) => void;
  cover: (pen: Pen, c: { labels: string[]; index: number; total: number; contents: (x: number, y: number, w: number, h: number) => void }) => void;
  notes: Draw;
}

/** Sets the text of the features and spells, a booklet page at a time. */
function detailPages(ref: Reference, fonts: Fonts, st: DetailStyle, body: number): DetailPage[] {
  const lead = body * LEAD;
  const pages: DetailPage[] = [];
  let page!: DetailPage;
  let y = 0;
  const newPage = (label: string) => {
    pages.push((page = { label, ops: [], starts: [] }));
    y = st.top;
  };
  const ensure = (h: number) => {
    if (y + h > st.bottom) newPage(page.label);
  };
  const line = (ln: Line, x: number, size: number, lh: number, bullet = false) => {
    ensure(lh);
    const top = y;
    page.ops.push((pen) => {
      if (bullet) pen.oval(x - 1.2, top + lh - size * 0.62, 0.32, 0.32, 0, K);
      pen.lines([ln], x, top + lh - size * LEAD, size);
    });
    y += lh;
  };
  const text = (runs: Run[], size: number, lh: number, indent = 0, bullet = false) => wrap(runs, st.w - indent, size, fonts).forEach((ln, i) => line(ln, st.x + indent, size, lh, bullet && i === 0));
  const blocks = (list: { runs: Run[]; indent?: number; bullet?: boolean; heading?: boolean }[]) => {
    for (const b of list) {
      const indent = (b.indent ?? 0) * 2.2;
      text(b.heading ? b.runs.map((r) => ({ ...r, b: true })) : b.runs, body, lead, indent, b.bullet);
      y += 0.6;
    }
  };
  /** An entry's name with a rule under it; kept together with the start of its text. */
  const title = (name: string, right: string, meta: string) => {
    const metaLines = meta ? wrap([{ t: meta, i: true }], st.w, 1.75, fonts) : [];
    ensure(4.6 + metaLines.length * 2.2 + lead * 2);
    page.starts.push(name);
    const top = y;
    page.ops.push((pen) => {
      const rw = right ? pen.width(right, 1.75) + 1.5 : 0;
      pen.fit(st.x, top + 3, st.w - rw, name, st.nameSize, { b: true, min: 2 });
      if (right) pen.t(st.x + st.w, top + 3, right, 1.75, { a: 'end', b: false, c: '#555' });
      pen.hr(st.x, top + 3.8, st.x + st.w, MUTE, 0.15);
    });
    y += 4.4;
    metaLines.forEach((ln) => line(ln, st.x, 1.75, 2.2));
    if (metaLines.length) y += 0.4;
  };

  // Features, traits and feats
  const groups = ref.featureGroups.map((g) => ({ ...g, items: g.items.filter((x) => x.blocks.length) })).filter((g) => g.items.length);
  if (groups.length) newPage(st.labels.features);
  for (const g of groups) {
    ensure(20);
    const top = y;
    page.ops.push((pen) => st.group.draw(pen, top, g.title));
    y += st.group.h;
    for (const it of g.items) {
      title(it.name, it.level ? `level ${it.level}` : '', '');
      blocks(it.blocks);
      y += 1;
    }
  }

  // Spells
  if (ref.spellLevels.length) newPage(st.labels.spells);
  for (const lv of ref.spellLevels) {
    ensure(22);
    y += 0.8;
    const top = y;
    page.ops.push((pen) => st.level.draw(pen, top, lv.level, lv.slots + (lv.pact ?? 0)));
    y += st.level.h;
    for (const s of lv.items) {
      title(s.name, [s.concentration && 'Concentration', s.ritual && 'Ritual'].filter(Boolean).join(' · '), [s.school, s.castingTime, s.range, s.components, s.duration].filter(Boolean).join(' · '));
      blocks(s.blocks);
      y += 1;
    }
  }
  return pages;
}

/** Booklets of 8: a cover with the contents, then up to 7 pages; blank pages at the end are for notes. */
export function detailBooklets(ref: Reference, fonts: Fonts, st: DetailStyle): Draw[][] {
  const tries = st.sizes.map((size) => detailPages(ref, fonts, st, size));
  const sheets = (p: DetailPage[]) => Math.ceil(p.length / 7);
  const pages = tries.find((t) => sheets(t) === sheets(tries[tries.length - 1]))!;
  const out: Draw[][] = [];
  for (let at = 0; at < pages.length; at += 7) {
    const mine = pages.slice(at, at + 7);
    // Section names in bold, then each entry with its page number.
    const rows: { text: string; page?: number }[] = [];
    let label = '';
    mine.forEach((p, i) => {
      if (p.starts.length && p.label !== label) rows.push({ text: titleCase((label = p.label).toLowerCase()) });
      p.starts.forEach((t) => rows.push({ text: t, page: i + 2 }));
    });
    const cover: Draw = (pen) =>
      st.cover(pen, {
        labels: [...new Set(mine.map((p) => p.label))],
        index: at / 7 + 1,
        total: sheets(pages),
        contents: (x, y, w, h) => {
          const cols = rows.length > 20 ? 2 : 1;
          const per = Math.ceil(rows.length / cols);
          const gap = Math.min(2.9, h / per);
          const cw = (w - (cols - 1) * 3) / cols;
          rows.forEach((r, i) => {
            const cx = x + Math.floor(i / per) * (cw + 3);
            const ry = y + (i % per) * gap;
            pen.fit(cx, ry, cw - 3, r.text, gap * 0.78, { b: !r.page });
            if (r.page) pen.t(cx + cw, ry, String(r.page), gap * 0.78, { a: 'end', b: false });
          });
        },
      });
    const body = mine.map((p, i): Draw => (pen) => {
      st.frame(pen, p.label, i + 2);
      p.ops.forEach((op) => op(pen));
    });
    while (body.length < 7) body.push(st.notes);
    out.push([cover, ...body]);
  }
  return out;
}
