/**
 * The pocket sheet: a fold-up booklet on one side of A4 landscape, 8 pages of 74.25 × 105 mm (A7), in two designs.
 * Sheet 1 is the character sheet. An optional sheet holds the notes insert, and further booklets
 * (same fold) hold the full text of features and spells.
 */
import { type PDFDocument as Doc, PDFDocument, StandardFonts } from 'pdf-lib';
import type { Character } from '../../model/character';
import type { Sheet } from '../../rules/derive';
import { embedCharacter } from '../pdf';
import type { Fonts } from '../pdfReference';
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
  /** Add booklets with the full text of features and spells (default true). */
  details?: boolean;
  /** Add the notes insert (default true). */
  insert?: boolean;
  /** Font files (regular, bold, italic, bold italic); fetched when left out. */
  fontFiles?: (ArrayBuffer | Uint8Array)[];
}

/** Regular, bold, italic, bold italic. Field notes has no bold: small caps and italics stand in. */
const FONTS: Record<PocketDesign, () => Promise<{ default: string }[]>> = {
  classic: () =>
    Promise.all([
      import('@fontsource/cabin/files/cabin-latin-400-normal.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-700-normal.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-400-italic.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-700-italic.woff?url'),
    ]),
  field: () =>
    Promise.all([
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff?url'),
      import('@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff?url'),
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff?url'),
      import('@fontsource/im-fell-english/files/im-fell-english-latin-400-italic.woff?url'),
    ]),
};
const FALLBACK: Record<PocketDesign, StandardFonts[]> = {
  classic: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  field: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
};

async function fetchFont(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font ${res.status}`);
  return res.arrayBuffer();
}

/** The design's own fonts; standard PDF fonts if they can't be loaded. */
async function loadFonts(doc: Doc, design: PocketDesign, files?: PocketOptions['fontFiles']): Promise<Fonts> {
  try {
    const data = files ?? (await Promise.all((await FONTS[design]()).map((m) => fetchFont(m.default))));
    doc.registerFontkit((await import('@pdf-lib/fontkit')).default);
    const [reg, bold, ital, boldItal] = await Promise.all(data.map((f) => doc.embedFont(f, { subset: true })));
    return { reg, bold, ital, boldItal };
  } catch (e) {
    console.warn('Pocket sheet: using standard fonts', e);
    const [reg, bold, ital, boldItal] = await Promise.all(FALLBACK[design].map((f) => doc.embedFont(f)));
    return { reg, bold, ital, boldItal };
  }
}

export async function exportPocket(char: Character, sheet: Sheet, options: PocketOptions = {}): Promise<Uint8Array> {
  const design = options.design ?? 'classic';
  const field = design === 'field';
  const doc = await PDFDocument.create();
  const fonts = await loadFonts(doc, design, options.fontFiles);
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
