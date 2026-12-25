import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { type InventoryItem, newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive, wornAc } from '../rules/derive';
import { packRows } from '../rules/pack';
import { realData } from './realData';

describe('packing list', () => {
  const dagger = { name: 'Dagger', ref: 'Dagger|XPHB' };

  it('puts the same item on one line, and remembers how many were starting equipment', () => {
    const rows = packRows(
      [
        { ...dagger, qty: 2, from: 'Rogue' },
        { ...dagger, qty: 1, from: 'Criminal' },
      ],
      [{ name: 'Rope', ref: 'Rope|XPHB', qty: 1 }, { ...dagger, ref: 'dagger|xphb', qty: 4 }],
    );
    expect(rows.map((r) => [r.name, r.qty, r.start, r.at])).toEqual([
      ['Dagger', 7, 3, 1],
      ['Rope', 1, 0, 0],
    ]);
    expect(rows[0].from).toEqual(['Rogue', 'Criminal']);
  });

  it('keeps items with their own wording, and the player’s own items, on their own lines', () => {
    const mine: InventoryItem = { name: 'Dagger', qty: 1, custom: { kind: 'weapon' } };
    const rows = packRows(
      [
        { name: 'a book of prayers', ref: 'Book|PHB', qty: 1, from: 'Acolyte' },
        { ...dagger, qty: 1, from: 'Rogue' },
      ],
      [{ name: 'Book', ref: 'Book|PHB', qty: 1 }, mine],
    );
    expect(rows.map((r) => r.name)).toEqual(['A book of prayers', 'Dagger', 'Book', 'Dagger']);
    expect(rows[3].own).toBe(mine);
    expect(new Set(rows.map((r) => r.key)).size).toBe(4);
  });

  it('gives each kind of armor its own armor class', () => {
    expect(wornAc({ type: 'LA|XPHB', ac: 11 }, 4, 2)).toBe(15);
    expect(wornAc({ type: 'MA', ac: 14, bonusAc: '+1' }, 4, 2)).toBe(17);
    expect(wornAc({ type: 'HA', ac: 16 }, 4, 2)).toBe(16);
    expect(wornAc({ type: 'S', ac: 2, bonusAc: '+2' }, 4, 2)).toBe(4);
  });
});

describe.runIf(process.env.INTEGRATION)('what the armor class is made of', () => {
  it('names the armor, the shield and the bonuses that count', async () => {
    const settings = defaultSettings('2024');
    const c = newCharacter(settings);
    c.background = 'Noble|XPHB';
    c.classes = [{ ref: 'Paladin|XPHB' }];
    c.levels = Array.from({ length: 2 }, () => ({ cls: 'Paladin|XPHB' }));
    c.abilities.base = { str: 15, dex: 8, con: 13, int: 8, wis: 12, cha: 14 };
    c.choices = { 'equip:class:0': ['A'], 'equip:bg:0': ['A'], 'cls:Paladin|XPHB:fp:Fighting Style': ['Defense|XPHB'] };
    const view = makeView(await realData(), settings);
    const s = derive(c, view);
    expect([s.ac, s.acNote]).toEqual([19, 'Chain Mail + Shield + Defense']);
    expect(s.analysis.gear.cpFrom).toEqual([{ from: 'Paladin', cp: 900 }, { from: 'Noble', cp: 2900 }]);
    expect(s.analysis.gear.items.find((i) => i.name === 'Longsword')?.from).toBe('Paladin');
    // The list tells weapons from cantrips, and shows the notes of both.
    c.classes.push({ ref: 'Cleric|XPHB' });
    c.levels.push({ cls: 'Cleric|XPHB' });
    c.choices['spells:Cleric|XPHB:cantrips'] = ['Sacred Flame|XPHB'];
    const { attacks } = derive(c, view);
    expect(attacks.map((a) => [a.name, a.notes, !!a.cantrip])).toEqual([
      ['Longsword', 'versatile 1d10', false],
      ['Javelin', 'range 30/120', false],
      ['Sacred Flame', 'Dexterity save', true],
      ['Unarmed Strike', undefined, false],
    ]);
    // Defense needs armor.
    c.settings = { ...c.settings, startingGear: 'gold' };
    const bare = derive(c, view);
    expect([bare.ac, bare.acNote]).toEqual([9, 'Unarmored']);
  });
});
