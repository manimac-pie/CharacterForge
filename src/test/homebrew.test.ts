import { describe, expect, it } from 'vitest';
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
