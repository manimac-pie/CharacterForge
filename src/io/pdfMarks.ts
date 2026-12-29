/** The marks in the sheet's circles: filled for proficiency, filled with a ring around it for Expertise, and empty when there's neither. */
import { PDFCheckBox, PDFDict, type PDFDocument, type PDFFont, type PDFForm, PDFName, type PDFPage, rgb } from 'pdf-lib';

/** The filled circle ends inside the sheet's own line, which reaches 3.1 points from the middle. */
const FILL = 2.9;
/** The ring for Expertise: far enough out to leave a white gap that's still there on paper. */
const RING = 4.45;
const LINE = 0.65;
const INK = rgb(0.1, 0.1, 0.1);

function drawing(doc: PDFDocument, content: string, width: number, height: number) {
  return doc.context.register(doc.context.flateStream(content, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height], Resources: {} }));
}

/** The sheet only has a drawing for its circles when they're marked. Without one for empty circles, pdf-lib draws a square around them. */
export function keepCirclesEmpty(doc: PDFDocument, form: PDFForm) {
  const nothing = drawing(doc, '', 1, 1);
  for (const field of form.getFields()) {
    if (!(field instanceof PDFCheckBox)) continue;
    for (const w of field.acroField.getWidgets()) {
      const normal = w.getAppearances()?.normal;
      if (normal instanceof PDFDict && !normal.has(PDFName.of('Off'))) normal.set(PDFName.of('Off'), nothing);
    }
  }
}

/** A circle with its middle at x, y, as a path. */
function circle(x: number, y: number, r: number) {
  const k = r * 0.5523;
  const at = (...n: number[]) => n.map((v) => v.toFixed(2)).join(' ');
  return [
    `${at(x + r, y)} m`,
    `${at(x + r, y + k, x + k, y + r, x, y + r)} c`,
    `${at(x - k, y + r, x - r, y + k, x - r, y)} c`,
    `${at(x - r, y - k, x - k, y - r, x, y - r)} c`,
    `${at(x + k, y - r, x + r, y - k, x + r, y)} c h`,
  ].join(' ');
}

/** Fills the circle when it's marked, with a ring around it for Expertise. It can still be switched off and on. */
export function fillCircle(doc: PDFDocument, box: PDFCheckBox, expertise = false) {
  const on = box.acroField.getOnValue() ?? PDFName.of('Yes');
  for (const w of box.acroField.getWidgets()) {
    const normal = w.getAppearances()?.normal;
    if (!(normal instanceof PDFDict)) continue;
    const r = w.getRectangle();
    const side = 2 * (expertise ? RING + LINE : FILL) + 0.2;
    const c = side / 2;
    w.setRectangle({ x: r.x + r.width / 2 - c, y: r.y + r.height / 2 - c, width: side, height: side });
    normal.set(on, drawing(doc, `0 g ${circle(c, c, FILL)} f${expertise ? ` 0 G ${LINE} w ${circle(c, c, RING)} S` : ''}`, side, side));
    // What's shown while pressing, which would still be the sheet's small dot.
    w.dict.lookupMaybe(PDFName.of('AP'), PDFDict)?.delete(PDFName.of('D'));
  }
}

/** What the marks mean, in one line with its middle at x. */
export function drawKey(page: PDFPage, font: PDFFont, x: number, y: number, size = 5.4) {
  const words = ['Proficiency', 'Expertise'];
  const mark = [5, 7.4];
  const between = 9;
  const widths = words.map((w, i) => mark[i] + font.widthOfTextAtSize(w, size));
  const middle = y + size * 0.36;
  let at = x - (widths[0] + between + widths[1]) / 2;
  words.forEach((word, i) => {
    const c = at + (i ? 3 : 1.8);
    page.drawCircle({ x: c, y: middle, size: 1.8, color: INK });
    if (i) page.drawCircle({ x: c, y: middle, size: 2.75, borderWidth: 0.45, borderColor: INK });
    page.drawText(word, { x: at + mark[i], y, size, font, color: INK });
    at += widths[i] + between;
  });
}
