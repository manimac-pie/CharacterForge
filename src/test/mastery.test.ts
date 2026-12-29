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
    // Soulknife's Psychic Blade has Vex for free; it isn't something to pick.
    expect(spec?.options.some((o) => o.label === 'Psychic Blade')).toBe(false);
    expect(spec?.options.every((o) => o.detail && !o.detail.includes('object'))).toBe(true);
    c.choices[spec!.id] = ['Longsword|XPHB', 'Longbow|XPHB', 'Javelin|XPHB'];
    c.equipment.extra = [{ name: 'Longsword', ref: 'Longsword|XPHB', qty: 1 }];
    const s = derive(c, view);
    expect(s.masteries.map((m) => `${m.weaponName}:${m.mastery}`)).toEqual(['Longsword:Sap', 'Longbow:Slow', 'Javelin:Slow']);
    expect(s.attacks.find((a) => a.name === 'Longsword')?.notes).toContain('mastery: Sap');
    const ref = buildReference(s);
    const g = ref.featureGroups.find((x) => x.title === 'Weapon mastery properties');
    // Only for what you carry; a +1 Javelin is a javelin.
    expect(g?.items.map((i) => i.name)).toEqual(['Sap (Longsword)']);
    c.equipment.extra.push({ name: '+1 Javelin', ref: '+1 Javelin|XDMG', qty: 1 }, { name: 'Longbow', ref: 'Longbow|XPHB', qty: 1 });
    expect(buildReference(derive(c, view)).featureGroups.find((x) => x.title === 'Weapon mastery properties')?.items.map((i) => i.name)).toEqual(['Sap (Longsword)', 'Slow (Longbow, Javelin)']);
    c.equipment.extra = [];
    expect(buildReference(derive(c, view)).featureGroups.some((x) => x.title === 'Weapon mastery properties')).toBe(false);
    expect(c.levels.length).toBe(1);
  });

  it('a weapon chosen for one class is greyed out for the other and for Weapon Master; one chosen twice is flagged', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Fighter|XPHB' }, { ref: 'Paladin|XPHB' }];
    c.levels = [...Array.from({ length: 4 }, () => ({ cls: 'Fighter|XPHB' })), { cls: 'Paladin|XPHB' }];
    c.abilities.base = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 14 };
    const fighter = 'cls:Fighter|XPHB:L1:Weapon Mastery:masteries';
    const paladin = 'cls:Paladin|XPHB:L1:Weapon Mastery:masteries';
    const option = (id: string, label: string) => derive(c, view).analysis.specs.find((s) => s.id === id)!.options.find((o) => o.label === label)!;
    c.choices[fighter] = ['Longsword|XPHB', 'Longbow|XPHB'];
    c.choices[paladin] = ['Flail|XPHB'];
    expect(option(paladin, 'Longsword')).toMatchObject({ disabled: true, detail: 'already chosen · Fighter' });
    expect(option(fighter, 'Flail')).toMatchObject({ disabled: true, detail: 'already chosen · Paladin' });
    expect(option(paladin, 'Javelin').disabled).toBeFalsy();
    // Your own picks stay as they are.
    expect(option(fighter, 'Longsword')).toMatchObject({ detail: 'Sap' });
    expect(option(fighter, 'Longsword').disabled).toBeFalsy();

    const asi = derive(c, view).analysis.specs.find((s) => s.options.some((o) => o.value === 'Weapon Master|XPHB'))!;
    c.choices[asi.id] = ['Weapon Master|XPHB'];
    const feat = derive(c, view).analysis.specs.find((s) => /Weapon Master.*:mastery$/.test(s.id))!;
    expect(feat.options.find((o) => o.label === 'Longsword')).toMatchObject({ disabled: true, detail: 'already chosen · Fighter' });
    c.choices[feat.id] = ['Greataxe|XPHB'];
    expect(option(paladin, 'Greataxe').detail).toBe('already chosen · Weapon Master');

    c.choices[paladin] = ['Longsword|XPHB', 'Flail|XPHB'];
    const s = derive(c, view);
    expect(s.warnings.filter((w) => /already chosen for/.test(w.text)).map((w) => [w.spec, w.text])).toEqual([[paladin, 'Paladin 1: Weapon Mastery: Longsword is already chosen for Fighter, choose a different weapon']]);
    expect(s.masteries.map((m) => m.weaponName)).toEqual(['Longsword', 'Longbow', 'Flail', 'Greataxe']);
  });

  it('a staff that is a focus is also a Quarterstaff', async () => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    c.equipment.extra = [{ name: 'Quarterstaff', ref: 'Quarterstaff|XPHB', qty: 1 }, { name: 'Staff', ref: 'Staff|XPHB', qty: 1 }];
    for (const pick of ['Staff|XPHB', 'Wooden Staff|XPHB', 'Quarterstaff|XPHB']) {
      c.choices['cls:Fighter|XPHB:L1:Weapon Mastery:masteries'] = [pick];
      const notes = derive(c, view).attacks.filter((a) => /staff/i.test(a.name)).map((a) => a.notes);
      expect(notes).toHaveLength(2);
      for (const n of notes) expect(n).toContain('mastery: Topple');
    }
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
    const enabled = (n: string) => spec!.options.some((o) => o.label === n);
    expect(enabled('Scimitar')).toBe(true);
    expect(enabled('Shortsword')).toBe(true);
    expect(enabled('Rapier')).toBe(true);
    expect(enabled('Whip')).toBe(true);
    expect(enabled('Dagger')).toBe(true);
    expect(enabled('Longsword')).toBe(false);
    expect(enabled('Greataxe')).toBe(false);
    expect(s.profs.weapons).toContain('Martial weapons with the Finesse or Light property');
  });

  it("Soulknife's Psychic Blades text shows the blade's traits, as the book's box does", async () => {
    const view = makeView(await realData(), defaultSettings('2024'));
    const c = newCharacter(defaultSettings('2024'));
    c.classes = [{ ref: 'Rogue|XPHB', subclass: 'Soulknife|XPHB' }];
    c.levels = Array.from({ length: 3 }, () => ({ cls: 'Rogue|XPHB' }));
    const s = derive(c, view);
    const text = JSON.stringify(s.features.find((f) => f.name === 'Psychic Blades')?.entries);
    expect(text).toContain('Simple Melee Weapon · 1d6 Psychic · Finesse, Thrown (60/120)');
    expect(text).toContain('Mastery: Vex');
    expect(text).toContain("doesn't count against the number of properties");
    expect(text).not.toContain('statblock');
    const ref = buildReference(s);
    const blade = ref.featureGroups.flatMap((g) => g.items).find((i) => i.name === 'Psychic Blades');
    expect(JSON.stringify(blade?.blocks)).toContain('1d6 Psychic');
  });
});
