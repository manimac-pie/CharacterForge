import type { PDFFont } from 'pdf-lib';
import type { Run } from './reference';

/** Helvetica in PDF forms only supports WinAnsi; map common typographic characters and drop the rest. */
export function pdfSafe(s: string): string {
  return String(s ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/•/g, '*')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');
}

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
