/**
 * Drawing tools for the pocket sheet: 8 pages of 74.25 × 105 mm (A7) on one side of A4 landscape.
 * Everything is drawn in mm on a page with y growing downward, as in the design mockup.
 */
import { type PDFDocument as Doc, type PDFFont, type PDFPage, clip, concatTransformationMatrix, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb, setLineCap, setLineJoin } from 'pdf-lib';
import { type Fonts, type Line, wrap } from '../pdfReference';
import { pdfSafe } from '../pdfText';
import type { Run } from '../reference';

export const MM = 72 / 25.4;
export const PW = 74.25;
export const PH = 105;
export const K = '#141414';
export const G = '#dcdcdc';
export const MUTE = '#8a8a8a';

const color = (hex: string) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const n = parseInt(h, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export type Img = Awaited<ReturnType<Doc['embedJpg']>>;
export interface TextOpts {
  a?: 'start' | 'middle' | 'end';
  c?: string;
  b?: boolean;
  i?: boolean;
}

/** Text set to fit a box: its lines, size and the lines that didn't fit. */
export interface Fitted {
  size: number;
  lines: (Line & { gap?: boolean })[];
  rest: (Line & { gap?: boolean })[];
}
export const LEAD = 1.27;
export const GAP = 0.4;

function layout(blocks: Run[][], w: number, size: number, fonts: Fonts): Fitted['lines'] {
  return blocks.flatMap((runs, i) => wrap(runs, w, size, fonts).map((l, j) => ({ ...l, gap: i > 0 && j === 0 })));
}

/** The largest size at which the text fits; at the smallest size, whatever is left over goes in `rest`. */
export function fitText(blocks: Run[][], w: number, h: number, fonts: Fonts, max: number, min: number): Fitted {
  for (let size = max; ; size -= 0.1) {
    const last = size - 0.1 < min;
    const lines = layout(blocks, w, size, fonts);
    let y = 0;
    let n = 0;
    for (; n < lines.length; n++) {
      y += size * (LEAD + (lines[n].gap ? GAP : 0));
      if (y > h) break;
    }
    if (n === lines.length || last) return { size, lines: lines.slice(0, n), rest: lines.slice(n) };
  }
}

/** Height of set lines. */
export const linesHeight = (lines: Fitted['lines'], size: number) => lines.reduce((sum, l) => sum + size * (LEAD + (l.gap ? GAP : 0)), 0);

/** Splits set lines over pages of height h. */
export function splitLines(lines: Fitted['lines'], size: number, h: number): Fitted['lines'][] {
  const out: Fitted['lines'][] = [];
  for (const l of lines) {
    const page = out[out.length - 1];
    if (page && linesHeight([...page, l], size) <= h) page.push(l);
    else out.push([{ ...l, gap: false }]);
  }
  return out;
}

export const para = (s: string): Run[][] =>
  String(s ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((t) => [{ t }]);

export class Pen {
  readonly fonts: Fonts;
  private page: PDFPage;
  private h: number;
  constructor(page: PDFPage, fonts: Fonts, h = PH) {
    this.page = page;
    this.fonts = fonts;
    this.h = h;
  }

  /** A path: line width (0 = none), fill, line color; optionally moved and scaled. */
  p(d: string, w = 0.4, fill = '#fff', c = K, at: { x?: number; y?: number; s?: number } = {}) {
    this.page.drawSvgPath(d, {
      x: at.x ?? 0,
      y: this.h - (at.y ?? 0),
      scale: at.s ?? 1,
      ...(fill !== 'none' ? { color: color(fill) } : {}),
      ...(w > 0 && c !== 'none' ? { borderColor: color(c), borderWidth: w } : {}),
    });
  }
  oval(x: number, y: number, rx: number, ry: number, w = 0.3, fill: string | 'none' = '#fff') {
    this.page.drawEllipse({ x, y: this.h - y, xScale: rx, yScale: ry, ...(fill !== 'none' ? { color: color(fill) } : {}), ...(w ? { borderColor: color(K), borderWidth: w } : {}) });
  }
  hr(x1: number, y: number, x2: number, c = K, w = 0.2) {
    this.line(x1, y, x2, y, c, w);
  }
  line(x1: number, y1: number, x2: number, y2: number, c = K, w = 0.2, dash?: number[]) {
    this.page.drawLine({ start: { x: x1, y: this.h - y1 }, end: { x: x2, y: this.h - y2 }, color: color(c), thickness: w, dashArray: dash });
  }
  private font(o: TextOpts): PDFFont {
    return o.b && o.i ? this.fonts.boldItal : o.b ? this.fonts.bold : o.i ? this.fonts.ital : this.fonts.reg;
  }
  width(text: string, size: number, o: TextOpts = {}) {
    return this.font(o).widthOfTextAtSize(pdfSafe(text), size);
  }
  /** Printed labels are centered and bold unless told otherwise. */
  t(x: number, y: number, text: string, size = 2, o: TextOpts = {}) {
    const opts = { a: 'middle', b: true, ...o } as const;
    const s = pdfSafe(text);
    if (!s) return;
    const w = this.width(s, size, opts);
    this.page.drawText(s, { x: opts.a === 'middle' ? x - w / 2 : opts.a === 'end' ? x - w : x, y: this.h - y, size, font: this.font(opts), color: color(opts.c ?? K) });
  }
  left(x: number, y: number, text: string, size = 2, o: TextOpts = {}) {
    this.t(x, y, text, size, { a: 'start', b: false, ...o });
  }
  /** One line of the character's own text, shrunk to fit (and cut short if it still doesn't). */
  fit(x: number, y: number, w: number, text: string | number | undefined, size: number, o: TextOpts & { min?: number } = {}) {
    let s = pdfSafe(String(text ?? '')).replace(/\n/g, ' ');
    if (!s) return;
    const opts = { a: 'start', b: false, ...o } as const;
    let z = size;
    const min = o.min ?? 1.4;
    while (z > min && this.width(s, z, opts) > w) z -= 0.1;
    while (s.length > 4 && this.width(s, z, opts) > w) s = `${s.replace(/\.\.\.$/, '').slice(0, -1).trimEnd()}...`;
    this.t(x, y, s, z, opts);
  }
  lines(lines: Fitted['lines'], x: number, y: number, size: number) {
    let top = y;
    for (const ln of lines) {
      top += size * (LEAD + (ln.gap ? GAP : 0));
      let cx = x;
      for (const s of ln.segs) {
        this.page.drawText(s.text, { x: cx, y: this.h - top + size * 0.3, size, font: s.font, color: color(K) });
        cx += s.font.widthOfTextAtSize(s.text, size);
      }
    }
    return top;
  }
  /** Text filling a box; returns what didn't fit. */
  box(blocks: Run[][], x: number, y: number, w: number, h: number, max = 2.6, min = 1.55) {
    const f = fitText(blocks, w, h, this.fonts, max, min);
    this.lines(f.lines, x, y, f.size);
    return { lines: f.rest, size: f.size };
  }
  image(img: Img, x: number, y: number, w: number, h: number) {
    const k = Math.min(w / img.width, h / img.height);
    this.page.drawImage(img, { x: x + (w - img.width * k) / 2, y: this.h - y - h + (h - img.height * k) / 2, width: img.width * k, height: img.height * k });
  }
}

export type Draw = (pen: Pen) => void;

/** Draws one booklet page at a spot on the paper (mm from its top left), upside down if asked. */
function place(page: PDFPage, fonts: Fonts, x: number, y: number, draw: Draw, o: { flip?: boolean; scale?: number } = {}) {
  const k = MM * (o.scale ?? 1);
  const left = x * MM;
  const bottom = (210 - y - PH) * MM;
  const m = o.flip ? ([-k, 0, 0, -k, left + PW * k, bottom + PH * k] as const) : ([k, 0, 0, k, left, bottom + (PH * MM - PH * k) / 2] as const);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...m), rectangle(0, 0, PW, PH), clip(), endPath(), setLineJoin(1), setLineCap(1));
  draw(new Pen(page, fonts));
  page.pushOperators(popGraphicsState());
}

function paper(page: PDFPage, fonts: Fonts, draw: Draw) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(MM, 0, 0, MM, 0, 0));
  draw(new Pen(page, fonts, 210));
  page.pushOperators(popGraphicsState());
}

const FOLD = '#c9c9c9';
const CUT = '#d0485b';

/** One booklet: 8 pages on a sheet of A4. The top row is upside down, so it's upright once folded. */
export function addBooklet(doc: Doc, fonts: Fonts, pages: Draw[]) {
  const page = doc.addPage([297 * MM, 210 * MM]);
  [5, 4, 3, 2].forEach((n, i) => place(page, fonts, i * PW, 0, pages[n - 1], { flip: true }));
  [6, 7, 8, 1].forEach((n, i) => place(page, fonts, i * PW, PH, pages[n - 1]));
  paper(page, fonts, (pen) => {
    for (const i of [1, 2, 3]) pen.line(i * PW, 0, i * PW, 210, FOLD, 0.2, [0.8, 0.8]);
    for (const [a, b] of [[0, PW], [3 * PW, 297]]) pen.line(a, PH, b, PH, FOLD, 0.2, [0.8, 0.8]);
    pen.hr(PW, PH, 3 * PW, CUT, 0.35);
  });
}

/** Two copies of the notes insert. Its pages are narrower, so it slides into the booklet's back cover. */
export function addInsert(doc: Doc, fonts: Fonts, pages: Draw[], o: { scale: number; how: string }) {
  const page = doc.addPage([297 * MM, 210 * MM]);
  const dx = (70 - PW * o.scale) / 2;
  for (const y of [0, PH]) pages.forEach((d, i) => place(page, fonts, i * 70 + dx, y, d, { scale: o.scale }));
  paper(page, fonts, (pen) => {
    for (const i of [1, 2, 3]) pen.line(i * 70, 0, i * 70, 210, FOLD, 0.2, [0.8, 0.8]);
    pen.hr(0, PH, 280, CUT, 0.35);
    pen.line(280, 0, 280, 210, CUT, 0.35);
  });
  // How to add it, down the strip that's cut off.
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(0, -MM, MM, 0, 280 * MM, 210 * MM));
  const pen = new Pen(page, fonts, 0);
  pen.t(105, -9.4, `1. Cut the red lines for two inserts.   2. ${o.how}`, 2.9, { b: false });
  pen.t(105, -5.4, "3. Tape the bottom of the booklet's back cover shut.   4. Slide the insert into the cut at the top of the back cover.", 2.9, { b: false });
  page.pushOperators(popGraphicsState());
}
