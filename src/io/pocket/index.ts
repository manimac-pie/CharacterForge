/**
 * The pocket sheet: a fold-up booklet on one side of A4 landscape, 8 pages of 74.25 × 105 mm (A7), in two designs.
 * Sheet 1 is the character sheet. An optional sheet holds the notes insert, and further booklets
 * (same fold) hold the text of features and spells.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { Character } from '../../model/character';
import type { Sheet } from '../../rules/derive';
import { embedCharacter } from '../pdf';
import { CABIN, type FontSet, loadFonts } from '../pdfFonts';
import { dataUrlToBytes } from '../portrait';
import { buildReference } from '../reference';
import { classicBooklet, classicDetails, classicInsert } from './classic';
import { detailBooklets } from './details';
import { fieldBooklet, fieldDetails, fieldInsert } from './field';
import { type Img, PW, addBooklet, addInsert } from './pen';

export type PocketDesign = 'classic' | 'field';

export interface PocketOptions {
  /** Classic character sheet boxes, or a dot-grid notebook (default classic). */
  design?: PocketDesign;
  /** Add booklets with the text of features and spells (default true). */
  details?: boolean;
  /** Add the notes insert (default true). */
  insert?: boolean;
  /** Font files (regular, bold, italic, bold italic); fetched when left out. */
  fontFiles?: (ArrayBuffer | Uint8Array)[];
}

/** Regular, bold, italic, bold italic. Field notes has no bold: small caps and italics stand in. */
const FIELD: FontSet = {
  load: () =>
    Promise.all([
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff?url'),
      import('@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff?url'),
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff?url'),
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff?url'),
    ]),
  standard: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
};

export async function exportPocket(char: Character, sheet: Sheet, options: PocketOptions = {}): Promise<Uint8Array> {
  const design = options.design ?? 'classic';
  const field = design === 'field';
  const doc = await PDFDocument.create();
  const fonts = await loadFonts(doc, field ? FIELD : CABIN, options.fontFiles);
  let portrait: Img | undefined;
  if (char.details.portrait) {
    try {
      portrait = await doc.embedJpg(dataUrlToBytes(char.details.portrait));
    } catch {
      /* ignore */
    }
  }
  const insert = options.insert !== false;
  addBooklet(doc, fonts, field ? fieldBooklet(char, sheet, portrait) : classicBooklet(char, sheet, portrait, insert));
  if (insert && field) addInsert(doc, fonts, fieldInsert(char, fonts), { scale: 1, how: 'Fold one in a zigzag.' });
  else if (insert) addInsert(doc, fonts, classicInsert(char, sheet, fonts), { scale: 70 / PW, how: 'Fold one in a zigzag, Backstory in front and Notes at the back.' });
  if (options.details !== false) for (const pages of detailBooklets(buildReference(sheet), fonts, field ? fieldDetails(char) : classicDetails(char))) addBooklet(doc, fonts, pages);
  await embedCharacter(doc, char, sheet);
  return doc.save();
}
