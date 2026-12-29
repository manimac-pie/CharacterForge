import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PDFCheckBox, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFTextField, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../data/util';
import { makeView } from '../data/view';
import { sides } from '../io/booklet';
import { SAVE_FIELDS, SKILL_FIELDS, TEXT_BLOCKS } from '../io/fieldMap';
import { exportBooklet, exportFullPages, exportPdf, importPdf, pdfSafe } from '../io/pdf';
import { trackersOf } from '../io/pdfTrackers';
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

describe.runIf(process.env.INTEGRATION)('proficiency and Expertise on the sheet', () => {
  it('fills the circle for proficiency, puts a ring around it for Expertise, and leaves other circles empty', async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.details.name = 'Vex';
    c.classes = [{ ref: 'Rogue|XPHB' }];
    c.levels = [{ cls: 'Rogue|XPHB' }];
    c.abilities.base = { str: 8, dex: 15, con: 14, int: 12, wis: 13, cha: 10 };
    c.choices['cls:Rogue|XPHB:start:skills:skill:0'] = ['acrobatics', 'perception', 'sleight of hand', 'stealth'];
    c.choices[derive(c, view).analysis.specs.find((x) => x.profCat === 'expertise')!.id] = ['sleight of hand', 'stealth'];
    const s = derive(c, view);
    expect(s.skills.filter((x) => x.expertise).map((x) => x.name)).toEqual(['sleight of hand', 'stealth']);
    const t = readFileSync('public/character-sheet.pdf');
    const bytes = await exportPdf(c, s, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer);
    writeFileSync('.cache/out/expertise.pdf', bytes);
    const form = (await PDFDocument.load(bytes)).getForm();
    const drawn = (name: string) => {
      const box = form.getCheckBox(name);
      const w = box.acroField.getWidgets()[0];
      const at = (w.getAppearances()!.normal as PDFDict).lookup(w.getAppearanceState()!, PDFRawStream);
      const content = new TextDecoder().decode(decodePDFRawStream(at).decode());
      return { on: box.isChecked(), filled: / f\b/.test(content), ring: / S\b/.test(content) };
    };
    for (const k of s.skills) expect(drawn(SKILL_FIELDS[k.name].check), k.name).toEqual({ on: k.prof, filled: k.prof, ring: k.expertise });
    for (const a of ABILITIES) expect(drawn(SAVE_FIELDS[a].check), a).toEqual({ on: s.saves[a].prof, filled: s.saves[a].prof, ring: false });
  });
});

describe.runIf(process.env.INTEGRATION)('room in the boxes', () => {
  // Preview on a Mac sets the text of every box again with wider margins, and leaves out what doesn't fit: "+2" printed as "+".
  it('every line of text fits with 7 points to spare, small numbers and large ones', async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.details.name = 'Thalia Brightwater of Candlekeep the Third';
    c.classes = [{ ref: 'Fighter|XPHB', subclass: 'Battle Master|XPHB' }, { ref: 'Monk|XPHB', subclass: 'Warrior of Mercy|XPHB' }];
    c.levels = ['Fighter|XPHB', 'Fighter|XPHB', 'Fighter|XPHB', 'Monk|XPHB', 'Monk|XPHB', 'Monk|XPHB'].map((cls) => ({ cls }));
    c.abilities.base = { str: 14, dex: 15, con: 14, int: 8, wis: 14, cha: 10 };
    const s = derive(c, view);
    const t = readFileSync('public/character-sheet.pdf');
    const big = { ...s, initiative: 12, ac: 21, speed: '120 ft', skills: s.skills.map((x) => ({ ...x, value: 17 })) };
    for (const sheet of [s, big]) {
      const doc = await PDFDocument.load(await exportPdf(c, sheet, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer));
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const tight: string[] = [];
      let lines = 0;
      for (const f of doc.getForm().getFields()) {
        if (!(f instanceof PDFTextField) || f.isMultiline() || !f.getText()) continue;
        lines++;
        for (const w of f.acroField.getWidgets()) {
          const size = Number(/([\d.]+) Tf/.exec(w.getDefaultAppearance() ?? '')?.[1]);
          // The size has to be on the box itself; Preview doesn't look at the field it belongs to.
          if (!(size > 0 && font.widthOfTextAtSize(f.getText()!, Math.round(size)) + 7 <= w.getRectangle().width)) tight.push(`${f.getName()}: ${f.getText()} at ${size}`);
        }
      }
      expect(tight).toEqual([]);
      expect(lines).toBeGreaterThan(40);
    }
  });
});

describe('booklet sheets', () => {
  // Fold the stack: page 1 is on the outside at the right, and every page is on the back of the one before it.
  it('puts the pages in order for printing on both sides', () => {
    expect(sides(4)).toEqual([[4, 1], [2, 3]]);
    expect(sides(8)).toEqual([[8, 1], [2, 7], [6, 3], [4, 5]]);
    for (const n of [4, 12, 40]) {
      const s = sides(n);
      expect(s.flat().sort((x, y) => x - y)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      // Turned over the short edge, the back's left half is behind the front's right half.
      for (let i = 0; i < s.length; i += 2) {
        expect(s[i + 1][0]).toBe(s[i][1] + 1);
        expect(s[i][0]).toBe(s[i + 1][1] + 1);
      }
      for (const [left, right] of s) expect(left + right).toBe(n + 1);
    }
  });
});

describe.runIf(process.env.INTEGRATION)('features & spells', () => {
  const t = readFileSync('public/character-sheet.pdf');
  const tpl = () => t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer;
  const fonts = ['400-normal', '700-normal', '400-italic', '700-italic'].map((f) => new Uint8Array(readFileSync(`node_modules/@fontsource/cabin/files/cabin-latin-${f}.woff`)));

  it('is a file of its own, on full pages or as a booklet, and restores the character too', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.details.name = 'Thalia';
    c.species = 'Elf|XPHB';
    c.speciesVariant = 'Elf; High Elf Lineage';
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }];
    c.choices['spells:Wizard|XPHB:cantrips'] = ['Fire Bolt|XPHB', 'Mage Hand|XPHB', 'Light|XPHB'];
    const sheet = derive(c, view);
    expect((await PDFDocument.load(await exportPdf(c, sheet, tpl()))).getPageCount()).toBe(3);

    mkdirSync('.cache/out', { recursive: true });
    const made = async (bytes: Uint8Array, file: string) => {
      writeFileSync(`.cache/out/thalia-${file}.pdf`, bytes);
      const back = await importPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, view);
      expect(back.fromFields).toBe(false);
      expect(back.char).toEqual(c);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getTitle()).toBe('Thalia: features & spells');
      return doc;
    };
    // One page of features, one of spells, the size of the sheet
    const full = await made(await exportFullPages(c, sheet, tpl()), 'features-and-spells');
    expect(full.getPages().map((p) => p.getSize())).toEqual([{ width: 612, height: 792 }, { width: 612, height: 792 }]);

    // Cover, features, spells and a page for notes: one sheet of A4, both sides
    const booklet = await made(await exportBooklet(c, sheet, tpl(), fonts), 'features-and-spells-booklet');
    expect(booklet.getPageCount()).toBe(2);
    for (const p of booklet.getPages()) expect(p.getSize().width / p.getSize().height).toBeCloseTo(297 / 210, 3);
    expect(booklet.catalog.getViewerPreferences()?.getDuplex()).toBe('DuplexFlipShortEdge');
  });

  it('says so when there is nothing to put in it', async () => {
    const settings = defaultSettings('2024');
    const c = newCharacter(settings);
    const sheet = derive(c, makeView(await realData(), settings));
    await expect(exportFullPages(c, sheet, tpl())).rejects.toThrow('no features or spells');
    await expect(exportBooklet(c, sheet, tpl(), fonts)).rejects.toThrow('no features or spells');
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
    const doc = await PDFDocument.load(await exportPdf(c, sheet, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer));
    const form = doc.getForm();
    expect(form.getTextField('HPMax').getText()).toBe(String(sheet.hpMax));
    expect(form.getTextField('HPCurrent').getText() ?? '').toBe('');
  });
});

describe.runIf(process.env.INTEGRATION)('pdf features & traits', () => {
  type Ed = '2014' | '2024';
  const make = async (ed: Ed, classes: [string, number, string?][], o: { species?: string; feats?: string[]; name?: string; pick?: string[]; gear?: string[] } = {}) => {
    const settings = { ...defaultSettings(ed), sources: [...defaultSettings(ed).sources, ...(ed === '2014' ? ['XGE', 'TCE'] : ['EFA'])] };
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.details.name = o.name ?? classes[0][0].split('|')[0];
    c.species = o.species;
    c.equipment.extra = (o.gear ?? []).map((name) => ({ name, ref: `${name}|XPHB`, qty: 1 }));
    c.classes = classes.map(([ref, , sub]) => ({ ref, subclass: sub }));
    c.levels = classes.flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
    c.abilities.base = { str: 14, dex: 14, con: 14, int: 16, wis: 14, cha: 16 };
    let sheet = derive(c, view);
    for (let i = 0; i < 4; i++) {
      const feats = [...(o.feats ?? [])].filter((f) => !sheet.feats.some((x) => x.name === f));
      for (const x of sheet.analysis.specs) {
        if ((c.choices[x.id] ?? []).length) continue;
        const want = x.options.filter((y) => feats.includes(y.label) || o.pick?.includes(y.label)).map((y) => y.value).slice(0, x.count);
        if (!want.length) continue;
        c.choices[x.id] = want;
        for (const w of want) feats.splice(feats.findIndex((f) => w.startsWith(f)), 1);
      }
      sheet = derive(c, view);
    }
    const t = readFileSync('public/character-sheet.pdf');
    const bytes = await exportPdf(c, sheet, t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer);
    mkdirSync('.cache/out', { recursive: true });
    writeFileSync(`.cache/out/features-${c.details.name}.pdf`, bytes);
    const form = (await PDFDocument.load(bytes)).getForm();
    const made = form.getFields().filter((f) => /^(Use|Pool|Roll|Note|New feature) \d+$/.test(f.getName()));
    const rects = made.map((f) => f.acroField.getWidgets()[0].getRectangle());
    const box = form.getTextField(TEXT_BLOCKS.features).acroField.getWidgets()[0].getRectangle();
    return { sheet, form, box, rects, ticks: made.filter((f) => f instanceof PDFCheckBox).length, count: (kind: string) => made.filter((f) => f instanceof PDFTextField && f.getName().startsWith(kind)).length, text: form.getTextField(TEXT_BLOCKS.features).getText() ?? '', later: form.getTextField(TEXT_BLOCKS.moreFeatures).getText() ?? '' };
  };

  it('gives a Paladin a pool to write down, a box to tick for every use, and room for more', async () => {
    const r = await make('2024', [['Paladin|XPHB', 5, 'Oath of Devotion|XPHB']], { species: 'Human|XPHB', feats: ['Lucky', 'Healer'] });
    expect(trackersOf(r.sheet).map((t) => [t.name, t.boxes ?? (t.pool ? '__/__' : t.rolls), t.small])).toEqual([
      ['Lay on Hands', '__/__', 'Long Rest'],
      ['Channel Divinity', 2, 'Long Rest; 1 back on a Short Rest'],
      ['Battle Medic', 10, "with a new Healer's Kit"],
      ["Paladin's Smite", 1, 'Long Rest'],
      ['Luck Points', 3, 'Long Rest'],
      ['Faithful Steed', 1, 'Long Rest'],
    ]);
    expect(r.ticks).toBe(17);
    // How much you have now and at most are both left to write down: they change with the level. And there's room for new features.
    expect([r.count('Pool'), r.count('New feature')]).toEqual([2, 3]);
    expect(r.form.getTextField('Pool 2').getText() ?? '').toBe('');
    // Every row of boxes leaves space for more after it.
    for (const b of r.rects.filter((x) => Math.abs(x.width - x.height) < 0.1)) expect(b.x + b.width).toBeLessThan(412 + 165 - 40);
    expect(r.text).toContain('Feats: ');
    expect(r.text).toContain('Paladin: Lay on Hands');
    // They're here now, not in the attacks box.
    expect(r.form.getTextField(TEXT_BLOCKS.attacks).getText()).not.toContain('Lay on Hands');
  });

  it("leaves room for a Diviner's rolls and boxes for Sorcery Points", async () => {
    const wizard = await make('2024', [['Wizard|XPHB', 14, 'Diviner|XPHB']], { species: 'Elf|XPHB' });
    expect(trackersOf(wizard.sheet).find((t) => t.name === 'Portent')).toMatchObject({ rolls: 3 });
    expect(wizard.count('Roll')).toBe(3);
    const sorcerer = await make('2024', [['Sorcerer|XPHB', 20, 'Draconic Sorcery|XPHB']]);
    expect(trackersOf(sorcerer.sheet).find((t) => t.name === 'Sorcery Points')).toMatchObject({ boxes: 20 });
    // "Short or Long Rest; d8" becomes d10 later, so it can be typed over.
    const bard = await make('2024', [['Bard|XPHB', 5, 'College of Lore|XPHB']]);
    expect(bard.form.getTextField('Note 1').getText()).toBe('Short or Long Rest; d8');
  });

  it('says what the masteries of the weapons you carry do, in the box or on the second page when the box is full', async () => {
    const topple = "Weapon Mastery: Topple (Quarterstaff). If you hit a creature with this weapon, you can force the creature to make a Constitution saving throw (DC 8 plus";
    const monk = await make('2024', [['Monk|XPHB', 5]], { name: 'Mastery', feats: ['Weapon Master'], pick: ['Staff'], gear: ['Quarterstaff'] });
    expect(monk.text.replace(/\s+/g, ' ')).toContain(topple);
    expect(monk.later).not.toContain('Topple');
    const fighter = await make('2024', [['Fighter|XPHB', 16, 'Battle Master|XPHB']], { name: 'Masteries', feats: ['Lucky', 'Healer'], pick: ['Battleaxe', 'Longsword', 'Greataxe', 'Handaxe', 'Javelin', 'Pike'], gear: ['Longsword', 'Javelin', 'Greataxe'] });
    expect(fighter.text).toContain('Weapon Mastery: Greataxe (Cleave), Javelin (Slow), Longsword (Sap)\n');
    expect(fighter.later).toContain('Sap (Longsword). If you hit a creature');
    // Chosen, but not carried
    expect(fighter.later).not.toMatch(/Handaxe|Battleaxe|Pike|Vex|Topple/);
    const unarmed = await make('2024', [['Monk|XPHB', 5]], { name: 'NoStaff', feats: ['Weapon Master'], pick: ['Staff'] });
    expect(unarmed.text + unarmed.later).not.toContain('Weapon Mastery');
  });

  it('keeps everything inside the box, however much there is', async () => {
    const all: Awaited<ReturnType<typeof make>>[] = [
      await make('2014', [['Fighter|PHB', 20, 'Battle Master|PHB']], { name: 'BattleMaster', feats: ['Lucky', 'Healer', 'Martial Adept'] }),
      await make('2024', [['Artificer|EFA', 20, 'Alchemist|EFA']], { name: 'Artificer' }),
      await make('2024', [['Cleric|XPHB', 6, 'Life Domain|XPHB'], ['Bard|XPHB', 5, 'College of Lore|XPHB'], ['Druid|XPHB', 5, 'Circle of the Land|XPHB'], ['Monk|XPHB', 4, 'Warrior of Mercy|XPHB']], { name: 'Many', species: 'Tiefling|XPHB', feats: ['Lucky', 'Healer'] }),
      await make('2014', [['Paladin|PHB', 6, 'Oath of Devotion|PHB'], ['Sorcerer|PHB', 8, 'Draconic Bloodline|PHB'], ['Warlock|PHB', 6, 'The Fiend|PHB']], { name: 'Sorcadin' }),
    ];
    for (const r of all) {
      const top = 405.5;
      expect(r.box.y).toBeCloseTo(35.88, 1);
      for (const b of r.rects) {
        expect(b.y).toBeGreaterThanOrEqual(r.box.y + (r.text ? r.box.height : 0));
        expect(b.y + b.height).toBeLessThanOrEqual(top);
        expect(b.x).toBeGreaterThanOrEqual(412);
        expect(b.x + b.width).toBeLessThanOrEqual(578);
      }
      expect(r.count('New feature')).toBeGreaterThan(0);
      // Nothing is lost: each class's features are here or on the second page.
      for (const c of r.sheet.analysis.classes) expect(`${r.text}\n${r.later}`).toContain(`${c.cls.name}: `);
    }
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
    const bytes = await exportPdf(c, derive(c, view), t.buffer.slice(t.byteOffset, t.byteOffset + t.byteLength) as ArrayBuffer);
    const back = await importPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, view);
    expect(back.char.settings.homebrewFiles).toEqual({ [entry]: brew });
    // The second copy (document info, hex) leaves the file out; its files list still names it.
    const { context } = await PDFDocument.load(bytes);
    const info = context.lookup(context.trailerInfo.Info, PDFDict);
    const copy = JSON.parse(info.lookup(PDFName.of('CharacterForgeData'), PDFHexString).decodeText());
    expect(copy.settings.homebrew).toEqual([entry]);
    expect(copy.settings.homebrewFiles).toBeUndefined();
  });
});
