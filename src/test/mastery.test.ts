import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { buildReference } from '../io/reference';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('weapon mastery (2024)', () => {
  it('Fighter picks 3 masteries from proficient weapons; attacks show them', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.species = 'Human|XPHB';
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    c.abilities.base = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
    const s0 = derive(c, view);
    const spec = s0.analysis.specs.find((s) => s.id === 'cls:Fighter|XPHB:L1:Weapon Mastery:masteries');
    expect(spec?.count).toBe(3);
    expect(spec?.options.find((o) => o.label === 'Longsword')?.detail).toBe('Sap');
    c.choices[spec!.id] = ['Longsword|XPHB', 'Longbow|XPHB', 'Javelin|XPHB'];
    c.equipment.extra = [{ name: 'Longsword', ref: 'Longsword|XPHB', qty: 1 }];
    const s = derive(c, view);
    expect(s.masteries.map((m) => `${m.weaponName}:${m.mastery}`)).toEqual(['Longsword:Sap', 'Longbow:Slow', 'Javelin:Slow']);
    expect(s.attacks.find((a) => a.name === 'Longsword')?.notes).toContain('mastery: Sap');
    const ref = buildReference(s);
    const g = ref.featureGroups.find((x) => x.title === 'Weapon mastery properties');
    expect(g?.items.map((i) => i.name)).toEqual(['Sap (Longsword)', 'Slow (Longbow, Javelin)']);
    expect(c.levels.length).toBe(1);
  });

  it('Barbarian masteries are melee weapons only; Wizards get none', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Barbarian|XPHB' }];
    c.levels = [{ cls: 'Barbarian|XPHB' }];
    const spec = derive(c, view).analysis.specs.find((s) => s.id.endsWith('Weapon Mastery:masteries'));
    expect(spec?.count).toBe(2);
    expect(spec?.options.some((o) => o.label === 'Longbow')).toBe(false);
    expect(spec?.options.some((o) => o.label === 'Greataxe')).toBe(true);
    const w = newCharacter(settings);
    w.classes = [{ ref: 'Wizard|XPHB' }];
    w.levels = [{ cls: 'Wizard|XPHB' }];
    expect(derive(w, view).analysis.specs.some((s) => s.id.endsWith('Weapon Mastery:masteries'))).toBe(false);
  });

  it('Rogue can master martial Finesse or Light weapons (Scimitar, Shortsword) but not a Longsword', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Rogue|XPHB' }];
    c.levels = [{ cls: 'Rogue|XPHB' }];
    const s = derive(c, view);
    const spec = s.analysis.specs.find((x) => x.id.endsWith('Weapon Mastery:masteries'));
    const enabled = (name: string) => spec?.options.find((o) => o.label === name)?.disabled !== true;
    expect(enabled('Scimitar')).toBe(true);
    expect(enabled('Shortsword')).toBe(true);
    expect(enabled('Rapier')).toBe(true);
    expect(enabled('Whip')).toBe(true);
    expect(enabled('Dagger')).toBe(true);
    expect(enabled('Longsword')).toBe(false);
    expect(enabled('Greataxe')).toBe(false);
    expect(s.profs.weapons).toContain('Martial weapons with the Finesse or Light property');
  });
});
