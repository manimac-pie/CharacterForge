import { describe, expect, it } from 'vitest';
import { filterItems, itemCatalog, itemCost, itemFacets, itemRules } from '../data/itemCatalog';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { type Edition, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe('item cost', () => {
  it('uses the largest coin that fits', () => {
    expect([200, 10, 1, 150000, 50].map((value) => itemCost({ value }))).toEqual(['2 GP', '1 SP', '1 CP', '1,500 GP', '5 SP']);
    expect(itemCost({ rarity: 'very rare', value: 5000 })).toBe('Very Rare');
  });
});

async function load(edition: Edition) {
  const data = await realData();
  const settings = defaultSettings(edition);
  return { data, settings, view: makeView(data, settings) };
}

describe.runIf(process.env.INTEGRATION)('item menu', () => {
  it('sorts every item into a known kind, without duplicates or unfilled text', async () => {
    for (const ed of ['2024', '2014'] as Edition[]) {
      const { view } = await load(ed);
      const t0 = performance.now();
      const all = itemCatalog(view);
      expect(performance.now() - t0).toBeLessThan(1500);
      expect(new Set(all.map((c) => c.ref)).size).toBe(all.length);
      const books = JSON.stringify(all.map((c) => [c.item.entries, itemRules(view, c.item)]));
      expect(books.match(/.{40}(\{=|\{#|\{\{|undefined|\[object).{20}/)?.[0]).toBeUndefined();
      const count = (cat: string) => all.filter((c) => c.cat === cat).length;
      expect(count('Weapons')).toBeGreaterThan(30);
      expect(count('Armor')).toBe(13);
      expect(count('Magic items')).toBeGreaterThan(300);
      expect(all.filter((c) => c.name === 'Dagger')).toHaveLength(1);
      expect(all.some((c) => c.name === 'Psychic Blade' || c.name === 'Arrow')).toBe(false);
    }
  });

  it('filters: any option within a filter, all filters together', async () => {
    const { view } = await load('2024');
    const all = itemCatalog(view);
    const f = { cat: 'Weapons' as const, q: '', picks: { Property: ['Finesse', 'Reach'], Category: ['Martial'] } };
    const names = filterItems(all, f).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Rapier', 'Whip', 'Glaive']));
    expect(names).not.toContain('Dagger');
    const cat = itemFacets(all, f).find((x) => x.name === 'Category')!;
    // Dagger and Dart are the simple ones with either property.
    expect(cat.options).toContainEqual({ value: 'Simple', count: 2 });
    expect(filterItems(all, { cat: 'All', q: 'healer', picks: {} }).map((c) => c.name)).toContain("Healer's Kit");
  });

  it('makes magic versions of ordinary items', async () => {
    const { view } = await load('2024');
    const all = itemCatalog(view);
    const group = (n: string) => all.find((c) => c.name === n)!;
    expect(group('+1 Weapon').bases!.map((b) => b.name)).toEqual(expect.arrayContaining(['Longsword', 'Dagger', 'Longbow']));
    expect(group('Adamantine Armor').bases!.map((b) => b.name)).not.toContain('Hide Armor');
    expect(group('Vorpal Sword').bases!.map((b) => b.name)).not.toContain('Mace');
    const sword = view.findItem('+1 Longsword|XDMG')!;
    expect(sword).toMatchObject({ name: '+1 Longsword', rarity: 'uncommon', bonusWeapon: '+1', dmg1: '1d8', _base: 'Longsword|XPHB', _variant: '+1 Weapon|XDMG' });
    expect(sword.entries[0]).toContain('+1 bonus to attack and damage');
    expect(view.findItem('+1 Longsword|XDMG')).toBe(sword);
    expect(view.findItem('+1 Banana|XDMG')).toBeUndefined();
    // They stay out of the lists other choices are built from.
    expect(view.items.some((i) => i.name === 'Bag of Holding' || i.name.startsWith('+1'))).toBe(false);
  });

  it('adds magic bonuses to AC and attacks, and keeps proficiency and mastery', async () => {
    const { view, settings } = await load('2024');
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB' }];
    c.abilities.base = { str: 16, dex: 10, con: 14, int: 8, wis: 12, cha: 10 };
    c.choices['cls:Fighter|XPHB:L1:Weapon Mastery:masteries'] = ['Longsword|XPHB'];
    const own = (...refs: string[]) => derive({ ...c, equipment: { ...c.equipment, extra: refs.map((ref) => ({ name: ref.split('|')[0], ref, qty: 1 })) } }, view);
    expect(own('Chain Mail|XPHB', 'Shield|XPHB').ac).toBe(18);
    expect(own('+1 Chain Mail|XDMG', '+2 Shield|XDMG').ac).toBe(21);
    const at = own('+1 Longsword|XDMG').attacks.find((x) => x.name === '+1 Longsword')!;
    expect(at.bonus).toBe('+6');
    expect(at.damage).toBe('1d8 + 4 slashing');
    expect(at.notes).toContain('mastery: Sap');
  });

  it('a 2014 Rogue is proficient with a magic rapier', async () => {
    const { view, settings } = await load('2014');
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Rogue|PHB' }];
    c.levels = [{ cls: 'Rogue|PHB' }];
    c.abilities.base = { str: 8, dex: 16, con: 14, int: 8, wis: 12, cha: 10 };
    c.equipment.extra = [{ name: '+1 Rapier', ref: '+1 Rapier|DMG', qty: 1 }];
    expect(derive(c, view).attacks.find((x) => x.name === '+1 Rapier')?.bonus).toBe('+6');
  });
});
