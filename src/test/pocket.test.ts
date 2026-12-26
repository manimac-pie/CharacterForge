import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { importPdf } from '../io/pdf';
import { exportPocket } from '../io/pocket';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

const classicFonts = ['400-normal', '700-normal', '400-italic', '700-italic'].map((f) => new Uint8Array(readFileSync(`node_modules/@fontsource/cabin/files/cabin-latin-${f}.woff`)));
const fell = (f: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/${f}.woff`));
const [reg, caps, ital] = ['im-fell-english/files/im-fell-english-latin-400-normal', 'im-fell-english-sc/files/im-fell-english-sc-latin-400-normal', 'im-fell-english/files/im-fell-english-latin-400-italic'].map(fell);
const fonts = { classic: classicFonts, field: [reg, caps, ital, ital] };

async function build(cls: string, level: number, subclass?: string) {
  const settings = defaultSettings('2024');
  const view = makeView(await realData(), settings);
  const c = newCharacter(settings);
  c.species = 'Elf|XPHB';
  c.speciesVariant = 'Elf; High Elf Lineage';
  c.background = 'Sage|XPHB';
  c.classes = [{ ref: cls, subclass }];
  c.levels = Array.from({ length: level }, () => ({ cls }));
  c.abilities.base = { str: 10, dex: 14, con: 14, int: 15, wis: 12, cha: 8 };
  c.details.name = 'Thalia Brightwater of Candlekeep';
  c.details.personality = 'I use long words that convey the impression of great erudition.';
  c.details.backstory = 'Raised among the archives of Candlekeep, she learned to read before she could walk. '.repeat(60);
  c.choices['equip:class:0'] = ['A'];
  c.choices['equip:bg:0'] = ['A'];
  // Fill every choice with its first options, a few times over as choices unlock others.
  for (let i = 0; i < 4; i++) for (const s of derive(c, view).analysis.specs) if (!c.choices[s.id]?.length) c.choices[s.id] = s.options.slice(0, s.count).map((o) => o.value);
  return { c, view, sheet: derive(c, view) };
}

describe.runIf(process.env.INTEGRATION)('pocket sheet', () => {
  it.each(
    (['classic', 'field'] as const).flatMap((design) =>
      (
        [
          ['Wizard|XPHB', 5, 'Evoker|XPHB'],
          ['Wizard|XPHB', 20, 'Evoker|XPHB'],
          ['Cleric|XPHB', 5, 'Life Domain|XPHB'],
          ['Fighter|XPHB', 3, 'Champion|XPHB'],
        ] as const
      ).map((x) => [design, ...x] as const),
    ),
  )('%s, %s %i: A4 landscape sheets that restore the character', async (design, cls, level, sub) => {
    const fontFiles = fonts[design];
    const { c, view, sheet } = await build(cls, level, sub);
    const bytes = await exportPocket(c, sheet, { design, fontFiles });
    mkdirSync('.cache/out', { recursive: true });
    writeFileSync(`.cache/out/pocket-${design}-${cls.split('|')[0]}-${level}.pdf`, bytes);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(2);
    for (const p of doc.getPages()) expect(p.getSize().width / p.getSize().height).toBeCloseTo(297 / 210, 3);
    const back = await importPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, view);
    expect(back.char).toEqual(c);
    const short = await PDFDocument.load(await exportPocket(c, sheet, { design, fontFiles, details: false, insert: false }));
    expect(short.getPageCount()).toBe(1);
  }, 60_000);
});
