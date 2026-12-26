import { type PDFFont, type PDFForm, type PDFPage, TextAlignment, rgb } from 'pdf-lib';
import type { Sheet } from '../rules/derive';
import type { LimitedUse } from '../rules/uses';
import { pdfSafe } from './pdfText';

/** Something to keep track of in play: a box to tick per use, a pool to write down ("____ / ____") or dice to roll and note. */
export interface Tracker {
  name: string;
  /** What brings it back, and anything short worth knowing: "Long Rest; d8". */
  small: string;
  /** The small print has something that changes with your level, so it can be typed over. */
  grows?: boolean;
  boxes?: number;
  /** Both numbers are left to the player: the most you have goes up with your level. */
  pool?: boolean;
  rolls?: number;
}

/** What the character can use only so often, in the order of the sheet: class, subclass, species, feats, free spells. */
export function trackersOf(sheet: Pick<Sheet, 'limited'>): Tracker[] {
  return sheet.limited.flatMap((u: LimitedUse): Tracker[] => {
    const free = u.note?.startsWith('without a spell slot');
    const small = [u.count === undefined ? 'Unlimited' : u.recovery, free && u.from ? `${u.from}, ${u.note}` : u.note].filter(Boolean).join('; ');
    const t: Tracker = { name: u.name, small, ...(/\d/.test(u.note ?? '') && { grows: true }) };
    if (u.count === undefined) return [t];
    if (u.count <= 0) return [];
    if (u.unit === 'HP pool') return [{ ...t, pool: true }];
    // The dice are rolled after the rest and their numbers used later.
    if (u.name === 'Portent') return [{ ...t, rolls: u.count }];
    return [{ ...t, boxes: u.count }];
  });
}

const INK = rgb(0.1, 0.1, 0.1);
const SOFT = rgb(0.36, 0.36, 0.36);
/** Few enough that every row has room on the right to draw more. */
const PER_ROW = 10;

/** The text in lines that fit the width. */
function wrap(font: PDFFont, text: string, size: number, width: number): string[] {
  const out: string[] = [];
  for (const word of pdfSafe(text).split(' ')) {
    const next = out.length ? `${out[out.length - 1]} ${word}` : word;
    if (out.length && font.widthOfTextAtSize(next, size) <= width) out[out.length - 1] = next;
    else out.push(word);
  }
  return out;
}

const sizes = (s: number) => ({ name: s, small: Math.max(4.8, s * 0.78), box: s * 0.92, step: s * 1.18, gap: s * 0.6, line: s * 1.3, spare: s * 1.75 });
type Sizes = ReturnType<typeof sizes>;
/** A little more room after the fifth, so ten are counted at a glance. */
const boxX = (i: number, z: Sizes) => (i % PER_ROW) * z.step + (i % PER_ROW >= 5 ? z.step * 0.35 : 0);

/** Where a tracker's texts go: the name, and what brings it back at the end of that line, or under it when both don't fit. */
function texts(t: Tracker, width: number, bold: PDFFont, font: PDFFont, z: Sizes) {
  const names = wrap(bold, t.name, z.name, width);
  const small = pdfSafe(t.small);
  const side = names.length === 1 && bold.widthOfTextAtSize(names[0], z.name) + font.widthOfTextAtSize(small, z.small) + z.name * 0.8 <= width;
  return { names, under: side ? [] : wrap(font, t.small, z.small, width) };
}
const rowsOf = (t: Tracker) => (t.boxes ? Math.ceil(t.boxes / PER_ROW) : t.pool || t.rolls ? 1 : 0);

export function trackersHeight(list: Tracker[], spare: number, width: number, bold: PDFFont, font: PDFFont, size: number): number {
  const z = sizes(size);
  return list.reduce((h, t) => {
    const { names, under } = texts(t, width, bold, font, z);
    return h + (names.length + rowsOf(t)) * z.line + under.length * z.small * 1.2 + z.gap;
  }, spare * z.spare);
}

export interface Place {
  x: number;
  /** The top edge. */
  y: number;
  width: number;
}

/**
 * Draws the list from the top down, with real tick boxes and fields to type in, and under it empty lines for what the
 * character gains later. Boxes start at the left, so there's room after them to draw more.
 */
export function drawTrackers(page: PDFPage, form: PDFForm, list: Tracker[], spare: number, at: Place, bold: PDFFont, font: PDFFont, size: number) {
  const z = sizes(size);
  const made: Record<string, number> = {};
  const id = (kind: string) => `${kind} ${(made[kind] = (made[kind] ?? 0) + 1)}`;
  const box = (x: number, base: number) =>
    form.createCheckBox(id('Use')).addToPage(page, { x, y: base - z.box * 0.12, width: z.box, height: z.box, borderWidth: 0.7, borderColor: INK, backgroundColor: rgb(1, 1, 1), textColor: INK });
  const blank = (kind: string, x: number, base: number, width: number) => {
    const f = form.createTextField(id(kind));
    f.addToPage(page, { x, y: base - z.name * 0.55, width, height: z.name * 1.8, borderWidth: 0, borderColor: undefined, backgroundColor: undefined, font });
    f.setFontSize(z.name);
    const y = base - z.name * 0.2 - 0.5;
    page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.5, color: INK });
  };
  /** Small print, which can be typed over if it changes with the level. */
  const smallPrint = (t: Tracker, text: string, x: number, base: number, width: number, right: boolean) => {
    const w = font.widthOfTextAtSize(text, z.small);
    if (!t.grows) return page.drawText(text, { x: right ? x + width - w : x, y: base, size: z.small, font, color: SOFT });
    const f = form.createTextField(id('Note'));
    if (right) f.setAlignment(TextAlignment.Right);
    f.setText(text);
    f.addToPage(page, { x: right ? x : x - 1, y: base - z.small * 0.62, width: width + 1, height: z.small * 1.9, borderWidth: 0, borderColor: undefined, backgroundColor: undefined, textColor: SOFT, font });
    f.setFontSize(z.small);
  };
  let { y } = at;
  for (const t of list) {
    const { names, under } = texts(t, at.width, bold, font, z);
    let base = y - z.name;
    names.forEach((l, i) => {
      if (i) base -= z.line;
      page.drawText(l, { x: at.x, y: base, size: z.name, font: bold, color: INK });
    });
    if (!under.length) {
      const from = bold.widthOfTextAtSize(names[0], z.name) + z.name * 0.4;
      smallPrint(t, pdfSafe(t.small), at.x + from, base, at.width - from, true);
    }
    for (const l of under) {
      base -= z.small * 1.2;
      smallPrint(t, l, at.x, base, at.width, false);
    }
    if (t.boxes)
      for (let i = 0; i < t.boxes; i++) {
        if (i % PER_ROW === 0) base -= z.line;
        box(at.x + boxX(i, z), base);
      }
    else if (t.pool) {
      base -= z.line;
      const w = z.name * 4;
      blank('Pool', at.x, base, w);
      page.drawText('/', { x: at.x + w + z.name * 0.4, y: base, size: z.name, font, color: INK });
      blank('Pool', at.x + w + z.name * 1.1, base, w);
    } else if (t.rolls) {
      base -= z.line;
      const each = at.width / t.rolls;
      for (let i = 0; i < t.rolls; i++) {
        const label = `Roll ${i + 1}:`;
        const w = font.widthOfTextAtSize(label, z.name) + 2;
        page.drawText(label, { x: at.x + i * each, y: base, size: z.name, font, color: INK });
        blank('Roll', at.x + i * each + w, base, Math.min(each - w - 5, z.name * 4));
      }
    }
    y = base - z.gap - (z.line - z.name);
  }
  for (let i = 0; i < spare; i++) {
    y -= z.spare;
    blank('New feature', at.x, y + z.name * 0.45, at.width);
  }
}
