import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { homebrewLabel, isHomebrewJson, isUploadedBrew, uploadedBrewEntry } from '../data/loader';
import { characterToJson, importJsonText } from '../io/json';
import { makeView } from '../data/view';
import { refOf } from '../data/util';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { classSpellList } from '../rules/spellcasting';
import { realData } from './realData';

const CM = 'collection/Avantris; Crooked Moon.json';

describe.runIf(process.env.INTEGRATION)('homebrew: The Crooked Moon', () => {
  it('loads species, subclasses and spells into the 2024 view', async () => {
    const data = await realData([CM]);
    const brewSources = data.sources.filter((s) => s.group === 'homebrew');
    expect(brewSources.map((s) => s.id).sort()).toEqual(['CrookedMoon14', 'CrookedMoon24']);
    expect(brewSources.find((s) => s.id === 'CrookedMoon24')?.edition).toBe('one');

    const settings = { ...defaultSettings('2024'), sources: ['XPHB', 'CrookedMoon24'], homebrew: [CM] };
    const view = makeView(data, settings);
    expect(view.races.some((r) => r.name === 'Ashborn' && r.source === 'CrookedMoon24')).toBe(true);
    expect(view.races.some((r) => r.source === 'CrookedMoon14')).toBe(false);
    const fighter = view.findClass('Fighter|XPHB')!;
    expect(view.subclassesOf(fighter).map((s) => s.name)).toContain('Barrow Guard');
    const cleric = view.findClass('Cleric|XPHB')!;
    expect(classSpellList(view, cleric).some((s) => s.source === 'CrookedMoon24')).toBe(true);

    const c = newCharacter(settings);
    c.species = 'Ashborn|CrookedMoon24';
    c.background = view.backgrounds.find((b) => b.source === 'CrookedMoon24')!.name + '|CrookedMoon24';
    c.classes = [{ ref: 'Fighter|XPHB', subclass: 'Barrow Guard|CrookedMoon24' }];
    c.levels = Array.from({ length: 3 }, () => ({ cls: 'Fighter|XPHB' }));
    const s = derive(c, view);
    expect(s.classLine).toBe('Fighter 3 (Barrow Guard)');
    expect(s.features.some((f) => f.source.startsWith('Barrow Guard 3'))).toBe(true);
    expect(s.speciesLine).toContain('Ashborn');
    expect(refOf(s.analysis.background!)).toBe(c.background);
  });

  it('shows the 2014 version in 2014 mode', async () => {
    const data = await realData([CM]);
    const settings = { ...defaultSettings('2014'), sources: ['PHB', 'CrookedMoon14'], homebrew: [CM] };
    const view = makeView(data, settings);
    expect(view.races.some((r) => r.name === 'Ashborn' && r.source === 'CrookedMoon14')).toBe(true);
    expect(view.subclassesOf(view.findClass('Barbarian|PHB')!).map((s) => s.name)).toContain('Path of the Experiment');
  });
});

describe.runIf(process.env.INTEGRATION)('starting gold', () => {
  it('2014 uses starting wealth dice; 2024 takes the gold-only packages', async () => {
    const data = await realData();
    const s14 = { ...defaultSettings('2014'), startingGear: 'gold' as const };
    const c14 = newCharacter(s14);
    c14.classes = [{ ref: 'Fighter|PHB' }];
    c14.levels = [{ cls: 'Fighter|PHB' }];
    c14.background = 'Soldier|PHB';
    const a = derive(c14, makeView(data, s14));
    expect(a.analysis.gear.goldDice).toMatchObject({ count: 5, faces: 4, mult: 10 });
    expect(a.analysis.gear.items).toHaveLength(0);

    const s24 = { ...defaultSettings('2024'), startingGear: 'gold' as const };
    const c24 = newCharacter(s24);
    c24.classes = [{ ref: 'Fighter|XPHB' }];
    c24.levels = [{ cls: 'Fighter|XPHB' }];
    c24.background = 'Soldier|XPHB';
    const b = derive(c24, makeView(data, s24));
    expect(b.analysis.gear.items).toHaveLength(0);
    expect(b.coins.gp).toBe(155 + 50);
    expect(b.analysis.specs.filter((x) => x.step === 'equipment')).toHaveLength(0);
  });
});

describe('uploaded homebrew files', () => {
  it('names an upload after its file, and a changed file gets a new entry', () => {
    const a = uploadedBrewEntry('My Brew.json', '{"feat":[]}');
    expect(isUploadedBrew(a)).toBe(true);
    expect(homebrewLabel(a)).toBe('My Brew');
    expect(uploadedBrewEntry('My Brew.json', '{"feat":[]}')).toBe(a);
    expect(uploadedBrewEntry('My Brew.json', '{"feat":[1]}')).not.toBe(a);
    expect(homebrewLabel('collection/50% Off.json')).toBe('50% Off');
  });

  it('accepts only files with character content', () => {
    expect(isHomebrewJson({ _meta: { sources: [] }, race: [{ name: 'X' }] })).toBe(true);
    expect(isHomebrewJson({ subclass: [{ name: 'X' }] })).toBe(true);
    expect(isHomebrewJson({ app: 'dnd-character-creator', classes: [] })).toBe(false);
    expect(isHomebrewJson({ monster: [{ name: 'X' }] })).toBe(false);
    expect(isHomebrewJson([1, 2])).toBe(false);
  });

  it('keeps uploaded contents in saved characters, only for files still listed', () => {
    const entry = uploadedBrewEntry('b.json', 'x');
    const gone = uploadedBrewEntry('old.json', 'y');
    const c = newCharacter({ ...defaultSettings('2024'), homebrew: [entry], homebrewFiles: { [entry]: { feat: [{ name: 'F' }] }, [gone]: { feat: [] } } });
    const back = importJsonText(characterToJson(c));
    expect(back.settings.homebrewFiles).toEqual({ [entry]: { feat: [{ name: 'F' }] } });
  });
});

describe.runIf(process.env.INTEGRATION)('uploaded homebrew: The Crooked Moon', () => {
  // Read in a hook: the body of a skipped describe still runs, and the file is only there once realData has cached it.
  let text: string;
  let entry: string;
  beforeAll(async () => {
    await realData([CM]);
    text = readFileSync(join(process.cwd(), '.cache', 'data', 'homebrew', CM), 'utf8');
    entry = uploadedBrewEntry('Crooked Moon.json', text);
  }, 60_000);

  it('loads like the same file from the homebrew collection, without changing the saved copy', async () => {
    const json = JSON.parse(text);
    const data = await realData([entry], { [entry]: json });
    const brew = data.sources.filter((s) => s.group === 'homebrew');
    expect(brew.map((s) => s.id).sort()).toEqual(['CrookedMoon14', 'CrookedMoon24']);
    expect(brew.every((s) => s.brew === entry)).toBe(true);
    expect(data.brewErrors).toEqual([]);
    const view = makeView(data, { ...defaultSettings('2024'), sources: ['XPHB', 'CrookedMoon24'] });
    expect(view.races.some((r) => r.name === 'Ashborn')).toBe(true);
    expect(json).toEqual(JSON.parse(text));
  });

  it('says to upload again when a character lists a file it no longer carries', async () => {
    const data = await realData([entry]);
    expect(data.brewErrors).toEqual(['Crooked Moon: the uploaded file isn’t saved with this character. Upload it again in Settings.']);
  });
});
