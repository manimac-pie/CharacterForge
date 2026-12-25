import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

const CROOKED_MOON = 'collection/Avantris; Crooked Moon.json';

describe.runIf(process.env.INTEGRATION)('the Altered feat (The Crooked Moon)', () => {
  it('asks for an augmentation and applies it', async () => {
    const base = defaultSettings('2024');
    const settings = { ...base, homebrew: [CROOKED_MOON], sources: [...base.sources, 'CrookedMoon24'] };
    const view = makeView(await realData([CROOKED_MOON]), settings);
    const c = newCharacter(settings);
    c.species = 'Human|XPHB';
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    c.abilities.base = { str: 10, dex: 14, con: 16, int: 10, wis: 10, cha: 10 };
    const feat = derive(c, view).analysis.specs.find((s) => s.options.some((o) => o.value === 'Altered|CrookedMoon24'))!;
    c.choices[feat.id] = ['Altered|CrookedMoon24'];
    const pick = (label: string) => derive(c, view).analysis.specs.find((s) => s.label === label)!;
    const which = pick('Choose a physical augmentation');
    expect(which.options.map((o) => o.label)).toEqual(['Aquatic Adaptation', 'Natural Armor', 'Natural Weapons', 'Night Vision']);
    c.choices[which.id] = ['Natural Armor'];
    const ability = pick('Choose the ability for Natural Armor');
    c.choices[ability.id] = ['Dexterity'];
    expect(derive(c, view)).toMatchObject({ ac: 15, acNote: 'Natural Armor' });
    c.choices[ability.id] = ['Constitution'];
    expect(derive(c, view).ac).toBe(16);
    c.choices[which.id] = ['Night Vision'];
    expect(derive(c, view)).toMatchObject({ ac: 12, darkvision: 60 });
    c.choices[which.id] = ['Aquatic Adaptation'];
    expect(derive(c, view).speed).toBe('30 ft, swim 30 ft');
  });
});
