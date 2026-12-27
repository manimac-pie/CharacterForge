/**
 * Draws the pages of the features & spells PDF (features/traits/feats and spell details).
 * Headers are copied from the character sheet's own page 1 and page 3 artwork;
 * the body follows the sheet's line-art style (clipped-corner frames, level badges, chevron slot bars).
 */
import { type PDFDocument, type PDFEmbeddedPage, type PDFFont, type PDFPage, StandardFonts, rgb } from 'pdf-lib';
import type { Character } from '../model/character';
import type { Sheet } from '../rules/derive';
import { type Block, type Reference, type Run, buildReference } from './reference';
import { pdfSafe } from './pdfText';

const INK = rgb(0.137, 0.122, 0.125);
const GREY = rgb(0.45, 0.45, 0.45);
const LIGHT = rgb(0.6, 0.6, 0.6);
const FRAME_GREY = rgb(0.78, 0.78, 0.78);
const W = 612;
const H = 792;
const HEADER_H = 117; // height of the header strip copied from the sheet
const BODY_TOP = H - HEADER_H - 8;
const BODY_BOTTOM = 44;
const FRAME = { x: 30, y: BODY_BOTTOM - 10, w: W - 60, h: BODY_TOP - BODY_BOTTOM + 18 };
const COL_GAP = 18;
const PAD = 14;
const COL_W = (FRAME.w - PAD * 2 - COL_GAP) / 2;
const COLS = [FRAME.x + PAD, FRAME.x + PAD + COL_W + COL_GAP];

export interface Fonts {
  reg: PDFFont;
  bold: PDFFont;
  ital: PDFFont;
  boldItal: PDFFont;
}
const fontOf = (f: Fonts, r: { b?: boolean; i?: boolean }) => (r.b && r.i ? f.boldItal : r.b ? f.bold : r.i ? f.ital : f.reg);

export interface Seg {
  text: string;
  font: PDFFont;
}
export interface Line {
  segs: Seg[];
}

/** Word-wraps styled runs to a width. */
export function wrap(runs: Run[], width: number, size: number, fonts: Fonts): Line[] {
  const lines: Line[] = [];
  let cur: Seg[] = [];
  let curW = 0;
  const push = () => {
    // trim trailing spaces
    while (cur.length && /^\s+$/.test(cur[cur.length - 1].text)) cur.pop();
    if (cur.length) lines.push({ segs: cur });
    cur = [];
    curW = 0;
  };
  for (const r of runs) {
    const font = fontOf(fonts, r);
    for (const tok of pdfSafe(r.t).split(/(\s+)/)) {
      if (!tok) continue;
      const isSpace = /^\s+$/.test(tok);
      const text = isSpace ? ' ' : tok;
      const w = font.widthOfTextAtSize(text, size);
      if (isSpace && !cur.length) continue;
      if (!isSpace && curW + w > width && cur.length) push();
      const last = cur[cur.length - 1];
      if (last && last.font === font) last.text += text;
      else cur.push({ text, font });
      curW += w;
    }
  }
  push();
  return lines;
}

/** Rounded-rectangle and clipped-corner SVG paths (y grows downward from the origin). */
const rr = (w: number, h: number, r: number) => `M${r},0 H${w - r} Q${w},0 ${w},${r} V${h - r} Q${w},${h} ${w - r},${h} H${r} Q0,${h} 0,${h - r} V${r} Q0,0 ${r},0 Z`;
const chamfer = (w: number, h: number, c: number) => `M${c},0 H${w - c} L${w},${c} V${h - c} L${w - c},${h} H${c} L0,${h - c} V${c} Z`;

class Flow {
  page!: PDFPage;
  col = 0;
  y = BODY_TOP;
  pageNo = 0;
  private doc: PDFDocument;
  private fonts: Fonts;
  private decorate: (page: PDFPage, flow: Flow) => void;
  constructor(doc: PDFDocument, fonts: Fonts, decorate: (page: PDFPage, flow: Flow) => void) {
    this.doc = doc;
    this.fonts = fonts;
    this.decorate = decorate;
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pageNo = this.doc.getPageCount();
    this.col = 0;
    this.y = BODY_TOP;
    this.decorate(this.page, this);
  }
  get x() {
    return COLS[this.col];
  }
  nextCol() {
    if (this.col === 0) {
      this.col = 1;
      this.y = BODY_TOP;
    } else this.newPage();
  }
  /** Makes sure `h` points fit in the current column, otherwise moves on. */
  ensure(h: number) {
    if (this.y - h < BODY_BOTTOM) this.nextCol();
  }
  text(t: string, x: number, baseline: number, size: number, font: PDFFont, color = INK) {
    const s = pdfSafe(t);
    if (s) this.page.drawText(s, { x, y: baseline, size, font, color });
  }
  /** Draws wrapped lines; each line is placed (and may move to the next column) individually. */
  lines(lines: Line[], size: number, lineH: number, indent = 0, bullet = false) {
    lines.forEach((ln, i) => {
      this.ensure(lineH);
      let x = this.x + indent;
      if (bullet && i === 0) this.text('•', x - 7, this.y - size, size, this.fonts.reg);
      for (const s of ln.segs) {
        this.text(s.text, x, this.y - size, size, s.font);
        x += s.font.widthOfTextAtSize(pdfSafe(s.text), size);
      }
      this.y -= lineH;
    });
  }
}

const BODY = 7.4;
const BODY_LH = 9.2;

function measureBlocks(blocks: Block[], fonts: Fonts): number {
  let h = 0;
  for (const b of blocks) h += wrap(b.runs, COL_W - (b.indent ?? 0) * 8 - (b.bullet ? 0 : 0), b.heading ? 8 : BODY, fonts).length * BODY_LH + 2.5;
  return h;
}

function drawBlocks(flow: Flow, blocks: Block[], fonts: Fonts) {
  for (const b of blocks) {
    const indent = (b.indent ?? 0) * 8;
    const size = b.heading ? 8 : BODY;
    const runs = b.heading ? b.runs.map((r) => ({ ...r, b: true })) : b.runs;
    flow.lines(wrap(runs, COL_W - indent, size, fonts), size, BODY_LH, indent, b.bullet);
    flow.y -= 2.5;
  }
}

/** Item title with a rule underneath and an optional small tag on the right (e.g. "3RD LEVEL"). */
function itemTitle(flow: Flow, fonts: Fonts, title: string, tags: string[]) {
  flow.ensure(28);
  const p = flow.page;
  flow.text(title, flow.x, flow.y - 9, 9.5, fonts.bold);
  let tx = flow.x + COL_W;
  for (const t of [...tags].reverse()) {
    const tw = fonts.bold.widthOfTextAtSize(t, 5.5);
    tx -= tw;
    flow.text(t, tx, flow.y - 8.5, 5.5, fonts.bold, GREY);
    tx -= 6;
  }
  p.drawLine({ start: { x: flow.x, y: flow.y - 11.5 }, end: { x: flow.x + COL_W, y: flow.y - 11.5 }, thickness: 0.8, color: INK });
  flow.y -= 15;
}

function groupHeading(flow: Flow, fonts: Fonts, title: string) {
  flow.ensure(56);
  const t = title.toUpperCase();
  flow.text(t, flow.x, flow.y - 7, 6.5, fonts.bold);
  flow.page.drawLine({ start: { x: flow.x, y: flow.y - 9.5 }, end: { x: flow.x + COL_W, y: flow.y - 9.5 }, thickness: 1.4, color: INK });
  flow.y -= 15;
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Level badge + chevron bars, drawn like page 3 of the sheet. */
function levelBar(flow: Flow, fonts: Fonts, level: number, slots: number, pact?: number) {
  const tall = level > 0;
  const hUnits = tall ? 46 : 38;
  const s = COL_W / 330;
  flow.ensure(hUnits * s + 40);
  const p = flow.page;
  const x0 = flow.x;
  const top = flow.y;
  const off = tall ? 8 : 0;
  const path = (d: string, width = 1.3, fill = true) =>
    p.drawSvgPath(d, { x: x0, y: top - off * s, scale: s, borderColor: INK, borderWidth: width, ...(fill ? { color: rgb(1, 1, 1) } : {}) });
  path('M2,3 L21,3 L27,19 L21,35 L2,35 Z', 1.6);
  path('M5,6 L19,6 L24,19 L19,32 L5,32 Z', 0.7, false);
  const num = String(level);
  flow.text(num, x0 + 13 * s - fonts.bold.widthOfTextAtSize(num, 12) / 2, top - (off + 24) * s, 12, fonts.bold);
  if (!tall) {
    path('M30,8 L318,8 L326,19 L318,30 L30,30 L36,19 Z');
    path('M33,11 L316,11 L322,19 L316,27 L33,27 L38,19 Z', 0.5, false);
    const t = 'CANTRIPS';
    flow.text(t, x0 + 178 * s - fonts.bold.widthOfTextAtSize(t, 7) / 2, top - 22 * s, 7, fonts.bold);
  } else {
    path('M30,8 L108,8 L116,19 L108,30 L30,30 L36,19 Z');
    path('M33,11 L106,11 L112,19 L106,27 L33,27 L38,19 Z', 0.5, false);
    path('M118,8 L318,8 L326,19 L318,30 L118,30 L124,19 Z');
    path('M121,11 L316,11 L322,19 L316,27 L121,27 L126,19 Z', 0.5, false);
    const total = pact ? `${slots}+${pact}P` : String(slots);
    flow.text(total, x0 + 73 * s - fonts.bold.widthOfTextAtSize(total, 10) / 2, top - (off + 23) * s, 10, fonts.bold);
    const n = slots + (pact ?? 0);
    for (let i = 0; i < n; i++) {
      p.drawRectangle({ x: x0 + (150 + i * 15) * s, y: top - (off + 23) * s, width: 10 * s, height: 10 * s, borderColor: INK, borderWidth: 0.8 });
    }
    flow.text('SLOTS TOTAL', x0 + 40 * s, top - 6 * s, 5, fonts.reg, LIGHT);
    flow.text('SLOTS EXPENDED', x0 + 128 * s, top - 6 * s, 5, fonts.reg, LIGHT);
  }
  flow.y = top - hUnits * s - 6;
}

function fitSize(font: PDFFont, text: string, max: number, width: number, min = 5) {
  let size = max;
  while (size > min && font.widthOfTextAtSize(text, size) > width) size -= 0.5;
  return size;
}

/** Writes a value into a header field rect (PDF coordinates of the sheet's form fields). */
function headerValue(page: PDFPage, fonts: Fonts, text: string, x: number, y: number, w: number, h: number, max: number, center = false) {
  const t = pdfSafe(text ?? '');
  if (!t) return;
  const size = fitSize(fonts.reg, t, max, w - 4);
  const tx = center ? x + (w - fonts.reg.widthOfTextAtSize(t, size)) / 2 : x + 2;
  page.drawText(t, { x: tx, y: y + Math.max(2, (h - size) / 2), size, font: fonts.reg, color: rgb(0, 0, 0) });
}

function footer(page: PDFPage, fonts: Fonts, label: string, pageNo: number) {
  const t = `${label.toUpperCase()} · PAGE ${pageNo}`;
  page.drawText(t, { x: (W - fonts.reg.widthOfTextAtSize(t, 5.5)) / 2, y: 16, size: 5.5, font: fonts.reg, color: LIGHT });
}

/** `template`: the pages of the character sheet. */
export async function addReferencePages(doc: PDFDocument, template: PDFPage[], sheet: Sheet, char: Character): Promise<Reference> {
  const ref = buildReference(sheet);
  const fonts: Fonts = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    ital: await doc.embedFont(StandardFonts.HelveticaOblique),
    boldItal: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
  };
  const box = { left: 0, bottom: H - HEADER_H, right: W, top: H };
  const hdr1: PDFEmbeddedPage = await doc.embedPage(template[0], box);
  const hdr3: PDFEmbeddedPage | undefined = template[2] ? await doc.embedPage(template[2], box) : undefined;

  // ---- Features, traits & feats
  if (ref.featureGroups.length) {
    const flow = new Flow(doc, fonts, (page, f) => {
      page.drawPage(hdr1, { x: 0, y: H - HEADER_H, width: W, height: HEADER_H });
      const d = char.details;
      headerValue(page, fonts, d.name, 48, 710, 173, 21, 15);
      headerValue(page, fonts, sheet.classLine, 270, 728, 106, 16, 8);
      headerValue(page, fonts, sheet.backgroundLine, 384, 728, 86, 16, 9);
      headerValue(page, fonts, d.playerName, 480, 728, 90, 16, 9);
      headerValue(page, fonts, sheet.speciesLine, 269, 702, 107, 16, 8);
      headerValue(page, fonts, d.alignment, 384, 702, 90, 16, 9);
      headerValue(page, fonts, d.xp, 480, 702, 90, 16, 9);
      // the sheet's frame: clipped corners + thin inner line, label at the bottom
      page.drawSvgPath(chamfer(FRAME.w, FRAME.h, 9), { x: FRAME.x, y: FRAME.y + FRAME.h, borderColor: INK, borderWidth: 1.3 });
      page.drawSvgPath(rr(FRAME.w - 8, FRAME.h - 8, 6), { x: FRAME.x + 4, y: FRAME.y + FRAME.h - 4, borderColor: INK, borderWidth: 0.6 });
      page.drawLine({ start: { x: FRAME.x + PAD + COL_W + COL_GAP / 2, y: FRAME.y + 22 }, end: { x: FRAME.x + PAD + COL_W + COL_GAP / 2, y: BODY_TOP + 2 }, thickness: 0.5, color: FRAME_GREY });
      const label = 'ADDITIONAL FEATURES, TRAITS & FEATS';
      page.drawText(label, { x: (W - fonts.bold.widthOfTextAtSize(label, 6.5)) / 2, y: FRAME.y + 8, size: 6.5, font: fonts.bold, color: INK });
      footer(page, fonts, 'Features & traits', f.pageNo);
    });
    for (const g of ref.featureGroups) {
      groupHeading(flow, fonts, g.title);
      for (const it of g.items) {
        const est = 15 + measureBlocks(it.blocks, fonts);
        if (est < BODY_TOP - BODY_BOTTOM && flow.y - est < BODY_BOTTOM) flow.nextCol();
        itemTitle(flow, fonts, it.name, it.level ? [`${ordinal(it.level).toUpperCase()} LEVEL`] : []);
        drawBlocks(flow, it.blocks, fonts);
        flow.y -= 4;
      }
      flow.y -= 4;
    }
  }

  // ---- Spells
  if (ref.spellLevels.length) {
    const sc = ref.spellcasting!;
    const flow = new Flow(doc, fonts, (page, f) => {
      if (hdr3) page.drawPage(hdr3, { x: 0, y: H - HEADER_H, width: W, height: HEADER_H });
      headerValue(page, fonts, sc.className, 48, 706, 208, 21, 14);
      headerValue(page, fonts, sc.ability, 284, 711, 65, 24, 14, true);
      headerValue(page, fonts, sc.dc, 384, 711, 65, 24, 14, true);
      headerValue(page, fonts, sc.attack, 488, 711, 65, 24, 14, true);
      // light grey column frames, like the sheet's spell columns
      for (const cx of COLS) page.drawSvgPath(rr(COL_W + 12, FRAME.h, 8), { x: cx - 6, y: FRAME.y + FRAME.h, borderColor: FRAME_GREY, borderWidth: 0.8 });
      footer(page, fonts, 'Spell details', f.pageNo);
    });
    for (const lvl of ref.spellLevels) {
      levelBar(flow, fonts, lvl.level, lvl.slots, lvl.pact);
      for (const sp of lvl.items) {
        const est = 60 + measureBlocks(sp.blocks, fonts);
        if (est < BODY_TOP - BODY_BOTTOM && flow.y - est < BODY_BOTTOM) flow.nextCol();
        itemTitle(flow, fonts, sp.name, [sp.concentration ? 'CONCENTRATION' : '', sp.ritual ? 'RITUAL' : ''].filter(Boolean));
        // school · source
        const src = `${sp.source}${sp.page ? ` p. ${sp.page}` : ''}`;
        flow.text(`${sp.level === 0 ? `${sp.school} cantrip` : `Level ${sp.level} ${sp.school}`} · ${sp.from}`, flow.x, flow.y - 6.5, 6.6, fonts.ital, GREY);
        flow.text(src, flow.x + COL_W - fonts.reg.widthOfTextAtSize(src, 5.5), flow.y - 6.5, 5.5, fonts.reg, LIGHT);
        flow.y -= 10;
        // underlined fields with labels beneath, like the sheet
        flow.ensure(34);
        const fw = (COL_W - 16) / 3;
        const fields: [string, string, number, number][] = [
          [sp.castingTime, 'CASTING TIME', 0, fw],
          [sp.range, 'RANGE', fw + 8, fw],
          [sp.duration, 'DURATION', (fw + 8) * 2, fw],
        ];
        for (const [v, l, dx, w] of fields) {
          const size = fitSize(fonts.reg, pdfSafe(v), 7, w, 4.5);
          flow.text(v, flow.x + dx, flow.y - 7, size, fonts.reg);
          flow.page.drawLine({ start: { x: flow.x + dx, y: flow.y - 9 }, end: { x: flow.x + dx + w, y: flow.y - 9 }, thickness: 0.5, color: LIGHT });
          flow.text(l, flow.x + dx, flow.y - 14.5, 4.8, fonts.bold);
        }
        flow.y -= 17;
        const compLines = wrap([{ t: sp.components }], COL_W, 7, fonts);
        flow.lines(compLines, 7, 8.4);
        // rule just under the last components line (its baseline is 1.4pt above the current y), label beneath
        flow.page.drawLine({ start: { x: flow.x, y: flow.y - 0.6 }, end: { x: flow.x + COL_W, y: flow.y - 0.6 }, thickness: 0.5, color: LIGHT });
        flow.text('COMPONENTS', flow.x, flow.y - 6.1, 4.8, fonts.bold);
        flow.y -= 10;
        drawBlocks(flow, sp.blocks, fonts);
        flow.y -= 8;
      }
      flow.y -= 4;
    }
  }
  return ref;
}
