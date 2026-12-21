import { describe, expect, it } from 'vitest';
import { cleanCustom, customLine } from '../data/customItem';
import { makeView } from '../data/view';
import { characterToJson, importJsonText } from '../io/json';
import { buildReference } from '../io/reference';
import { type InventoryItem, newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

const blade: InventoryItem = { name: 'Moonfang', qty: 1, custom: cleanCustom({ kind: 'weapon', category: 'martial', dmg: '1d8', dmg2: '1d10', dmgType: 'R', props: ['V', 'T'], range: '20/60', bonus: 1, text: 'It glows.\nSoftly.' }) };

describe('custom items', () => {
  it('describes them on one line', () => {
    expect(customLine(blade)).toBe('+1 · 1d8 Radiant · Versatile (1d10), Thrown (20/60)');
    expect(customLine({ name: 'Bow', qty: 1, custom: cleanCustom({ kind: 'weapon', ranged: true, dmg: '1d6', dmgType: 'P', range: '80/320' }) })).toBe('1d6 Piercing · Range 80/320');
    expect(customLine({ name: 'Mail', qty: 1, custom: cleanCustom({ kind: 'armor', armor: 'MA', ac: 14 }) })).toBe('Medium armor · AC 14 + Dex modifier (max 2)');
    expect(customLine({ name: 'Old item', qty: 1 })).toBe('');
  });

  it('keeps only what fits the kind, and survives bad files', () => {
    expect(cleanCustom({ kind: 'gear', text: ' A map ', dmg: '1d8', ac: 15 })).toEqual({ kind: 'gear', text: 'A map' });
    expect(cleanCustom({ kind: 'weapon', dmgType: 'toString', props: ['F', 'nope'], range: '5', dmg2: 'x', bonus: 'x' })).toMatchObject({ dmgType: 'S', props: ['F'], range: undefined, dmg2: undefined, bonus: undefined });
    expect(cleanCustom({ kind: 'spaceship' })).toBeUndefined();
    expect(cleanCustom(undefined)).toBeUndefined();
  });

  it('are saved and loaded', () => {
    const c = newCharacter();
    c.equipment.extra = [blade, { name: 'Old item', qty: 2 }];
    expect(importJsonText(characterToJson(c)).equipment.extra).toEqual(c.equipment.extra);
  });
});

describe.runIf(process.env.INTEGRATION)('custom items on the sheet', () => {
  it('count toward attacks and AC, and their descriptions are printed', async () => {
    const settings = defaultSettings('2024');
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    c.abilities.base = { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 10 };
    c.settings.startingGear = 'gold';
    c.equipment.extra = [blade, { name: 'Scales', qty: 1, custom: cleanCustom({ kind: 'armor', armor: 'MA', ac: 15 }) }, { name: 'Lid', qty: 1, custom: cleanCustom({ kind: 'shield', ac: 3 }) }];
    const s = derive(c, makeView(await realData(), settings));
    expect(s.attacks.find((a) => a.name === 'Moonfang')).toEqual({ name: 'Moonfang', bonus: '+6', damage: '1d8 + 4 radiant', notes: 'range 20/60, versatile 1d10' });
    expect([s.ac, s.acNote]).toEqual([20, 'Scales + shield']);
    const items = buildReference(s).featureGroups.find((g) => g.title === 'Custom items')!.items;
    expect(items.map((i) => i.name)).toEqual(['Moonfang']);
    expect(items[0].blocks.map((b) => b.runs[0].t)).toEqual(['+1 · 1d8 Radiant · Versatile (1d10), Thrown (20/60)', 'It glows.', 'Softly.']);
  });
});
