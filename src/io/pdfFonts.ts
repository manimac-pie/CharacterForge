/** Fonts that go inside a PDF. */
import { type PDFDocument, StandardFonts } from 'pdf-lib';
import type { Fonts } from './pdfText';

/** Regular, bold, italic and bold italic: the files, and the standard PDF fonts to use if they can't be loaded. */
export interface FontSet {
  load: () => Promise<{ default: string }[]>;
  standard: StandardFonts[];
}

export const CABIN: FontSet = {
  load: () =>
    Promise.all([
      import('@fontsource/cabin/files/cabin-latin-400-normal.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-700-normal.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-400-italic.woff?url'),
      import('@fontsource/cabin/files/cabin-latin-700-italic.woff?url'),
    ]),
  standard: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
};

export type FontFiles = (ArrayBuffer | Uint8Array)[];

async function fetchFont(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font ${res.status}`);
  return res.arrayBuffer();
}

/** `files`: the font files themselves; fetched when left out. */
export async function loadFonts(doc: PDFDocument, set: FontSet, files?: FontFiles): Promise<Fonts> {
  try {
    const data = files ?? (await Promise.all((await set.load()).map((m) => fetchFont(m.default))));
    doc.registerFontkit((await import('@pdf-lib/fontkit')).default);
    const [reg, bold, ital, boldItal] = await Promise.all(data.map((f) => doc.embedFont(f, { subset: true })));
    return { reg, bold, ital, boldItal };
  } catch (e) {
    console.warn('PDF: using standard fonts', e);
    const [reg, bold, ital, boldItal] = await Promise.all(set.standard.map((f) => doc.embedFont(f)));
    return { reg, bold, ital, boldItal };
  }
}
