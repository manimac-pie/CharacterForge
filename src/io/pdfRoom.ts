/**
 * Room for the text in the sheet's boxes. Preview on a Mac, and iPhones and iPads, don't use the text as it's drawn in the
 * PDF: they set every box again themselves, with wider margins and the font size rounded to whole points, and leave out
 * what doesn't fit then. An initiative of +2 printed as "+". The numbers here were measured with Preview's own engine.
 */
import { type PDFFont, type PDFForm, PDFName, PDFNumber, PDFTextField, TextAlignment } from 'pdf-lib';

/** Their margins around the text of a large box, both sides together. */
export const MARGIN = 8;
/** The size they draw a font size at, if that's larger. */
export const drawnSize = (size: number) => Math.max(size, Math.round(size));
/** How far apart they put the lines of a large box, by whole font size. */
const LINES: Record<number, number> = { 4: 5, 5: 6, 6: 7, 7: 8, 8: 10 };
export const lineHeight = (size: number, leading: number) => Math.max(size * leading, LINES[Math.round(size)] ?? size * 1.25);

/** Their margins around a single line, both sides together: a little more for longer text. */
const margins = (width: number) => 7 + Math.min(5, width * 0.045);
/** How much wider a box may get on one side without running into the sheet's frames. */
const WIDER = 4;

/** Gives every single line of text the room it needs: a wider box where there's space for it, smaller text where there isn't. */
export function makeRoom(form: PDFForm, font: PDFFont) {
  const boxes = form.getFields().flatMap((f) => f.acroField.getWidgets().map((w) => ({ w, page: w.P()?.toString(), r: w.getRectangle() })));
  for (const field of form.getFields()) {
    if (!(field instanceof PDFTextField)) continue;
    const align = field.getAlignment();
    const text = field.isMultiline() ? '' : (field.getText() ?? '');
    let changed = false;
    for (const w of field.acroField.getWidgets()) {
      let da = w.getDefaultAppearance() ?? field.acroField.getDefaultAppearance();
      let size = Number(/([\d.]+) Tf/.exec(da ?? '')?.[1] ?? 0);
      if (!da || !size) continue;
      if (text) {
        const box = boxes.find((b) => b.w.dict === w.dict)!;
        const need = (at: number) => {
          const width = font.widthOfTextAtSize(text, drawnSize(at));
          return width + margins(width);
        };
        const short = need(size) - box.r.width;
        if (short > 0) {
          const beside = boxes.filter((b) => b !== box && b.page === box.page && b.r.y < box.r.y + box.r.height && box.r.y < b.r.y + b.r.height);
          const space = (gaps: number[]) => Math.max(0, Math.min(WIDER, ...gaps.filter((g) => g >= 0)));
          const left = space(beside.map((b) => box.r.x - (b.r.x + b.r.width)));
          const right = space(beside.map((b) => b.r.x - (box.r.x + box.r.width)));
          // The text stays where it is: centered text gets as much on both sides, other text on the side it runs to.
          const both = Math.min(left, right, short / 2);
          const [l, r] = align === TextAlignment.Center ? [both, both] : align === TextAlignment.Right ? [Math.min(left, short), 0] : [0, Math.min(right, short)];
          box.r = { ...box.r, x: box.r.x - l, width: box.r.width + l + r };
          w.setRectangle(box.r);
          while (need(size) > box.r.width + 0.01 && size > 4) size = Math.ceil(size) - 1;
          da = da.replace(/\S+\s+[\d.]+ Tf/, `/Helv ${size} Tf`);
          field.acroField.setDefaultAppearance(da);
          changed = true;
        }
      }
      // They only look at the box itself, not at the field it belongs to.
      w.setDefaultAppearance(da);
      if (align) w.dict.set(PDFName.of('Q'), PDFNumber.of(align));
    }
    if (changed) field.updateAppearances(font);
  }
}
