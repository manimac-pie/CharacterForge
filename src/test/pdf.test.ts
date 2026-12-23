import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PDFDocument, type PDFHexString, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { TEXT_BLOCKS } from '../io/fieldMap';
import { exportPdf, importPdf, pdfSafe } from '../io/pdf';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe('pdfSafe', () => {
  it('maps typographic characters to WinAnsi-safe text', () => {
    expect(pdfSafe('Wizard’s “tome” — 1d8 × 2 −1')).toBe(`Wizard's "tome" - 1d8 x 2 -1`);
  });
});

describe.runIf(process.env.INTEGRATION)('pdf round trip', () => {
  it('exports a filled sheet and restores the exact character', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.species = 'Elf|XPHB';
    c.speciesVariant = 'Elf; High Elf Lineage';
    c.background = 'Sage|XPHB';
    c.classes = [{ ref: 'Wizard|XPHB', subclass: 'Evoker|XPHB' }, { ref: 'Fighter|XPHB' }];
    c.levels = ['Wizard|XPHB', 'Wizard|XPHB', 'Fighter|XPHB', 'Wizard|XPHB', 'Fighter|XPHB'].map((cls) => ({ cls }));
    c.abilities.base = { str: 13, dex: 14, con: 13, int: 15, wis: 12, cha: 8 };
    c.choices['bg:ability:alt'] = ['0'];
    c.choices['bg:ability:pick'] = ['int', 'con'];
    c.choices['spells:Wizard|XPHB:cantrips'] = ['Fire Bolt|XPHB', 'Mage Hand|XPHB', 'Light|XPHB'];
    c.choices['spells:Wizard|XPHB:book'] = ['Magic Missile|XPHB', 'Shield|XPHB', 'Misty Step|XPHB'];
    c.choices['spells:Wizard|XPHB:prepared'] = ['Magic Missile|XPHB', 'Shield|XPHB'];
    c.choices['equip:class:0'] = ['A'];
    c.choices['equip:bg:0'] = ['A'];
    c.details.name = 'Thalia Brightwater';
    c.details.alignment = 'Neutral Good';
    c.details.backstory = 'Raised among the archives of Candlekeep — “a quiet life”.';
    const sheet = derive(c, view);
    const template = readFileSync('public/character-sheet.pdf');
    const bytes = await exportPdf(c, sheet, template.buffer.slice(template.byteOffset, template.byteOffset + template.byteLength) as ArrayBuffer);
    mkdirSync('.cache/out', { recursive: true });
    writeFileSync('.cache/out/thalia.pdf', bytes);
    const back = await importPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, view);
    expect(back.fromFields).toBe(false);
    expect(back.char).toEqual(c);
    console.log(JSON.stringify({ ac: sheet.ac, hp: sheet.hpMax, attacks: sheet.attacks, inv: sheet.inventory.map((i) => i.name), coins: sheet.coins }, null, 1));
  });
});

describe.runIf(process.env.INTEGRATION)('pdf detail pages option', () => {
  it('adds the detail pages by default and leaves them out when asked', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.species = 'Elf|XPHB';
    c.speciesVariant = 'Elf; High Elf Lineage';
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }];
    c.choices['spells:Wizard|XPHB:cantrips'] = ['Fire Bolt|XPHB', 'Mage Hand|XPHB', 'Light|XPHB'];
    const sheet = derive(c, view);
    const t = readFileSync('public/character-sheet.pdf');
    const tpl = () => t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer;
    const { PDFDocument } = await import('pdf-lib');
    const withDetails = await PDFDocument.load(await exportPdf(c, sheet, tpl()));
    const without = await PDFDocument.load(await exportPdf(c, sheet, tpl(), { details: false }));
    expect(withDetails.getPageCount()).toBeGreaterThan(3);
    expect(without.getPageCount()).toBe(3);
  });
});

describe.runIf(process.env.INTEGRATION)('pdf hit points and wizard prepare-yourself option', () => {
  it('fills max HP only; wizard can leave prepared spells to the player', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }];
    c.choices['spells:Wizard|XPHB:book'] = ['Magic Missile|XPHB', 'Shield|XPHB'];
    c.choices['spells:Wizard|XPHB:prepared'] = ['Magic Missile|XPHB'];
    c.choices['spells:Wizard|XPHB:prepared-manual'] = ['1'];
    const sheet = derive(c, view);
    expect(sheet.analysis.specs.some((s) => s.id === 'spells:Wizard|XPHB:prepared')).toBe(false);
    expect(sheet.warnings.some((w) => /Prepare/.test(w.text))).toBe(false);
    expect(sheet.spellcasting[0].prepared.size).toBe(0);
    const t = readFileSync('public/character-sheet.pdf');
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(await exportPdf(c, sheet, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer, { details: false }));
    const form = doc.getForm();
    expect(form.getTextField('HPMax').getText()).toBe(String(sheet.hpMax));
    expect(form.getTextField('HPCurrent').getText() ?? '').toBe('');
  });
});

describe.runIf(process.env.INTEGRATION)('pdf class resources', () => {
  it("lists a Paladin's Lay on Hands pool in Attacks & Spellcasting", async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Paladin|XPHB', subclass: 'Oath of Devotion|XPHB' }];
    c.levels = Array.from({ length: 5 }, () => ({ cls: 'Paladin|XPHB' }));
    const t = readFileSync('public/character-sheet.pdf');
    const bytes = await exportPdf(c, derive(c, view), t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer, { details: false });
    const { PDFDocument } = await import('pdf-lib');
    const text = (await PDFDocument.load(bytes)).getForm().getTextField(TEXT_BLOCKS.attacks).getText();
    expect(text).toContain('Lay on Hands: 25 HP pool (Long Rest)');
    expect(text).toContain('Channel Divinity: 2 uses');
  });
});

describe.runIf(process.env.INTEGRATION)('pdf with uploaded homebrew', () => {
  it('carries the uploaded file in the attachment but not in the uncompressed copy', async () => {
    const data = await realData();
    const entry = 'upload:abc/My Brew.json';
    const brew = { _meta: { sources: [{ json: 'MyBrew', full: 'My Brew' }] }, feat: [{ name: 'Brew Feat', source: 'MyBrew', entries: ['x'.repeat(5000)] }] };
    const settings = { ...defaultSettings('2024'), homebrew: [entry], homebrewFiles: { [entry]: brew } };
    const c = newCharacter(settings);
    const view = makeView(data, settings);
    const t = readFileSync('public/character-sheet.pdf');
    const bytes = await exportPdf(c, derive(c, view), t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer, { details: false });
    const back = await importPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, view);
    expect(back.char.settings.homebrewFiles).toEqual({ [entry]: brew });
    // The second copy (document info, hex) leaves the file out; its files list still names it.
    const info = (await PDFDocument.load(bytes)).getInfoDict().lookup(PDFName.of('CharacterForgeData'));
    const copy = JSON.parse((info as PDFHexString).decodeText());
    expect(copy.settings.homebrew).toEqual([entry]);
    expect(copy.settings.homebrewFiles).toBeUndefined();
  });
});
