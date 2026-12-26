/* What the sheet adds up beyond the class table: limited uses, Sneak Attack, heavy weapons and what you can carry. */
import { describe, expect, it } from 'vitest';
import type { Ability } from '../data/util';
import { makeView } from '../data/view';
import { limitedUses as pocketUses, attackRows } from '../io/pocket/content';
import { newCharacter } from '../model/character';
import { CORE_SOURCES, defaultSettings } from '../model/settings';
import { carryLine } from '../rules/carry';
import { derive, featureLabel } from '../rules/derive';
import { resourceLine } from '../rules/resources';
import type { FeatureEntry } from '../rules/types';
import { type UsesEnv, limitedLines, usesOf } from '../rules/uses';
import { realData } from './realData';

type Ed = '2014' | '2024';
interface Setup {
  /** [class, level, subclass] */
  classes?: [string, number, string?][];
  species?: string;
  variant?: string;
  background?: string;
  scores?: Partial<Record<Ability, number>>;
  books?: string[];
  /** Books left out. */
  without?: string[];
  items?: [string, number][];
  /** Options to pick wherever they're offered. */
  pick?: string[];
}

async function sheet(ed: Ed, o: Setup) {
  const settings = { ...defaultSettings(ed), startingGear: 'gold' as const, sources: [...CORE_SOURCES[ed], ...(o.books ?? [])].filter((x) => !o.without?.includes(x)) };
  const c = newCharacter(settings);
  c.classes = (o.classes ?? []).map(([ref, , subclass]) => ({ ref, ...(subclass ? { subclass } : {}) }));
  c.levels = (o.classes ?? []).flatMap(([cls, n]) => Array.from({ length: n }, () => ({ cls })));
  Object.assign(c, { species: o.species, speciesVariant: o.variant, background: o.background });
  c.abilities.base = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...o.scores };
  c.equipment.extra = (o.items ?? []).map(([ref, qty]) => ({ ref, name: ref.split('|')[0], qty }));
  const view = makeView(await realData(), settings);
  let s = derive(c, view);
  // A pick can open the next one.
  for (let i = 0; i < 3 && o.pick; i++) {
    for (const x of s.analysis.specs) {
      const want = x.options.filter((y) => o.pick!.includes(y.label)).map((y) => y.value);
      if (want.length) c.choices[x.id] = want.slice(0, x.count);
    }
    s = derive(c, view);
  }
  o.classes?.forEach(([, , sub], i) => sub && expect(s.analysis.classes[i].sub?.name).toBe(sub.split('|')[0]));
  return { s, uses: s.limited.map(resourceLine), attack: (name: string) => s.attacks.find((a) => a.name === name) };
}

const env = (o: Partial<UsesEnv> = {}): UsesEnv => ({ mod: () => 3, pb: 2, level: 5, ...o });
const feature = (text: string | unknown[], o: Partial<FeatureEntry> = {}): FeatureEntry => ({ name: 'Trick', source: 'Rogue 3', entries: Array.isArray(text) ? text : [text], ...o });
const read = (text: string | unknown[], e?: Partial<UsesEnv>) => usesOf(feature(text), env(e)).map((u) => [u.name, u.count, u.recovery, u.note].filter((x) => x !== undefined));

describe('limited uses in a feature’s own words', () => {
  it('reads how often, and which rest brings it back', () => {
    expect(read('You can use this feature a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a Long Rest.')).toEqual([['Trick', 3, 'Long Rest']]);
    expect(read('You can do so a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a short or long rest.')).toEqual([['Trick', 2, 'Short or Long Rest']]);
    expect(read('Once you use this feature, you can’t do so again until you finish a Long Rest.'.replace('’', "'"))).toEqual([['Trick', 1, 'Long Rest']]);
    expect(read('You regain one expended use when you finish a Short Rest. You can use it a number of times equal to your Proficiency Bonus. You regain all expended uses when you finish a Long Rest.')).toEqual([['Trick', 2, 'Long Rest; 1 back on a Short Rest']]);
  });

  it('says what else brings it back', () => {
    const once = "Once you use this feature, you can't use it again until you finish a Long Rest";
    expect(read(`${once} unless you spend 5 Sorcery Points (no action required) to restore your use of it.`)).toEqual([['Trick', 1, 'Long Rest', 'or spend 5 Sorcery Points']]);
    expect(read(`${once} or until you expend a spell slot of 1st level or higher.`)).toEqual([['Trick', 1, 'Long Rest', 'or expend a spell slot of 1st level or higher']]);
    expect(read(`${once}. You can also restore your use of it by expending a level 5 spell slot (no action required).`)).toEqual([['Trick', 1, 'Long Rest', 'or expend a level 5 spell slot']]);
  });

  it('leaves out what isn’t about you, or not yet', () => {
    expect(read("Once you use this feature on a creature, you can't use it on that creature again until you finish a long rest.")).toEqual([]);
    expect(read("Starting at 9th level, you can shout. Once you do, you can't do so again until you finish a long rest.")).toEqual([]);
    expect(read('You have resistance to fire damage.')).toEqual([]);
  });

  it('puts single uses together where there’s little room', () => {
    const one = (name: string, recovery = 'Long Rest', note?: string) => ({ name, count: 1, unit: 'uses' as const, recovery, note });
    expect(limitedLines([one('A'), { ...one('B'), count: 3 }, one('C'), one('D', 'Short or Long Rest'), one('E', 'Long Rest', 'or expend a spell slot')])).toEqual([
      'B: 3 uses (Long Rest)',
      'D: 1 use (Short or Long Rest)',
      'E: 1 use (or expend a spell slot; Long Rest)',
      'Once per Long Rest: A, C',
    ]);
  });
});

describe.runIf(process.env.INTEGRATION)('limited uses on the sheet', () => {
  it('2014: dice, subclass features and species traits', async () => {
    const { uses } = await sheet('2014', { classes: [['Fighter|PHB', 7, 'Battle Master|PHB']], species: 'Dragonborn|PHB' });
    expect(uses).toEqual(['Second Wind: 1 use (1d10 + 7 HP; Short or Long Rest)', 'Action Surge: 1 use (Short or Long Rest)', 'Breath Weapon: 1 use (Short or Long Rest)', 'Superiority Dice: 5 dice (d8; Short or Long Rest)']);
    expect((await sheet('2014', { classes: [['Wizard|PHB', 14, 'School of Divination|PHB']] })).uses).toContain('Portent: 3 dice (d20; Long Rest)');
    expect((await sheet('2014', { classes: [['Cleric|PHB', 1, 'War Domain|PHB']], scores: { wis: 16 } })).uses).toEqual(['War Priest: 3 uses (Long Rest)']);
  });

  it('2024: the same, by the new rules', async () => {
    const { uses } = await sheet('2024', { classes: [['Fighter|XPHB', 7, 'Battle Master|XPHB']], species: 'Orc|XPHB' });
    expect(uses).toContain('Superiority Dice: 5 dice (d8; Short or Long Rest)');
    expect(uses).toContain('Know Your Enemy: 1 use (or expend one Superiority Die; Long Rest)');
    expect(uses).toContain('Adrenaline Rush: 3 uses (Short or Long Rest)');
    // Improved Warding Flare, 6th level: back on a Short Rest too.
    const flare = async (n: number) => (await sheet('2024', { classes: [['Cleric|XPHB', n, 'Light Domain|XPHB']], scores: { wis: 14 } })).uses.find((x) => x.startsWith('Warding Flare'));
    expect([await flare(3), await flare(6)]).toEqual(['Warding Flare: 2 uses (Long Rest)', 'Warding Flare: 2 uses (Short or Long Rest)']);
  });

  it('artificers', async () => {
    const tce = await sheet('2014', { classes: [['Artificer|TCE', 7, 'Armorer|TCE']], scores: { int: 16 }, books: ['TCE'], pick: ['Guardian'] });
    expect(tce.uses).toEqual(['Infused Items: 3 items (Long Rest)', 'Flash of Genius: 3 uses (Long Rest)', 'Defensive Field: 3 uses (Long Rest)']);
    const infiltrator = await sheet('2014', { classes: [['Artificer|TCE', 15, 'Armorer|TCE']], scores: { int: 16 }, books: ['TCE'], pick: ['Infiltrator'] });
    expect(infiltrator.uses.filter((x) => /Defensive Field|Guardian/.test(x))).toEqual([]);
    const efa = await sheet('2024', { classes: [['Artificer|EFA', 14, 'Alchemist|EFA']], scores: { int: 16 }, books: ['EFA'] });
    expect(efa.uses).toContain('Flash of Genius: 3 uses (Long Rest; 1 back on a Short Rest)');
    expect(efa.uses).toContain('Experimental Elixir: 4 items (Long Rest)');
    expect(efa.uses).toContain('Lesser Restoration: 3 uses (without a spell slot; Long Rest)');
    expect(efa.uses.filter((x) => x.startsWith('Restorative Reagents'))).toEqual([]);
  });

  it('spells without a slot stand there once, by their own name', async () => {
    const psi = await sheet('2024', { classes: [['Fighter|XPHB', 18, 'Psi Warrior|XPHB']] });
    expect(psi.uses.filter((x) => /Telekine/.test(x))).toEqual(['Telekinesis: 1 use (without a spell slot, or expend a Psionic Energy Die; Long Rest)']);
    // Not until 3rd and 5th level.
    const elf = async (n: number) => (await sheet('2024', { classes: [['Rogue|XPHB', n]], species: 'Elf|XPHB', variant: 'Elf; Drow Lineage' })).s.limited.map((u) => u.name);
    expect([await elf(1), await elf(5)]).toEqual([[], ['Faerie Fire', 'Darkness']]);
    // Always under a sanctuary spell after a rest: nothing to count.
    expect((await sheet('2014', { classes: [['Monk|PHB', 11, 'Way of the Open Hand|PHB']] })).s.limited.map((u) => u.name)).toEqual(['Ki', 'Wholeness of Body']);
  });

  it('feats and invocations', async () => {
    const lucky = await sheet('2024', { classes: [['Rogue|XPHB', 5]], background: 'Wayfarer|XPHB' });
    expect(lucky.uses).toContain('Luck Points: 3 points (Long Rest)');
    // The halfling's Lucky has no uses to count.
    expect((await sheet('2014', { classes: [['Rogue|PHB', 5]], species: 'Halfling|PHB' })).uses).toEqual([]);
    const talisman = await sheet('2014', { classes: [['Warlock|PHB', 7]], books: ['TCE'], pick: ['Pact of the Talisman', 'Protection of the Talisman'] });
    expect(talisman.s.limited.map((u) => [u.name, u.count])).toEqual([['Protection of the Talisman', 3], ['Pact of the Talisman', 3]]);
  });

  it('Harness Divine Power goes by the class, and only with its book', async () => {
    const harness = async (cls: string, n: number, without: string[] = []) => (await sheet('2014', { classes: [[cls, n]], without })).s.limited.find((u) => u.name === 'Harness Divine Power')?.count;
    expect([await harness('Paladin|PHB', 7), await harness('Cleric|PHB', 5), await harness('Paladin|PHB', 7, ['TCE'])]).toEqual([2, 1, undefined]);
  });

  it('on the pocket sheet with their number', async () => {
    const { s } = await sheet('2014', { classes: [['Fighter|PHB', 3, 'Battle Master|PHB']] });
    expect(pocketUses(s).at(-1)).toEqual({ name: 'Superiority Dice (d8)', count: '4', rest: 'Short or Long' });
  });
});

describe.runIf(process.env.INTEGRATION)('Sneak Attack', () => {
  it('goes with finesse and ranged weapons, and by rogue levels', async () => {
    const { s, attack } = await sheet('2024', { classes: [['Rogue|XPHB', 5], ['Fighter|XPHB', 2]], scores: { str: 14, dex: 16 }, items: [['Rapier|XPHB', 1], ['Shortbow|XPHB', 1], ['Mace|XPHB', 1]] });
    expect(s.sneakAttack).toBe('3d6');
    expect(['Rapier', 'Shortbow', 'Mace'].map((n) => /Sneak Attack \+3d6/.test(attack(n)!.notes ?? ''))).toEqual([true, true, false]);
    expect(featureLabel(s, s.features.find((f) => f.name === 'Sneak Attack')!)).toBe('Sneak Attack (3d6)');
    expect((await sheet('2024', { classes: [['Fighter|XPHB', 2]], items: [['Rapier|XPHB', 1]] })).attack('Rapier')!.notes).not.toMatch(/Sneak/);
  });
});

describe.runIf(process.env.INTEGRATION)('heavy weapons', () => {
  it('2014: too heavy for Small characters, however strong', async () => {
    const items: [string, number][] = [['Greatsword|PHB', 1], ['Longsword|PHB', 1]];
    const small = await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Halfling|PHB', scores: { str: 16 }, items });
    expect([small.attack('Greatsword')!.disadvantage, small.attack('Longsword')!.disadvantage]).toEqual([true, undefined]);
    expect(small.attack('Greatsword')!.notes).toMatch(/^Disadvantage: too heavy for a Small creature/);
    expect(attackRows(small.s, 5)[0].name).toBe('Greatsword (Disadv.)');
    expect((await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Half-Orc|PHB', scores: { str: 8 }, items })).attack('Greatsword')!.disadvantage).toBeUndefined();
  });

  it('2024: Strength 13 in melee, Dexterity 13 at range', async () => {
    const items: [string, number][] = [['Greatsword|XPHB', 1], ['Longbow|XPHB', 1]];
    const at = async (str: number, dex: number) => {
      const { attack } = await sheet('2024', { classes: [['Fighter|XPHB', 1]], species: 'Halfling|XPHB', scores: { str, dex }, items });
      return ['Greatsword', 'Longbow'].map((n) => /Disadvantage: ([^,]+, needs \w+ 13)/.exec(attack(n)!.notes ?? '')?.[1]);
    };
    expect(await at(12, 13)).toEqual(['heavy, needs Strength 13', undefined]);
    expect(await at(13, 12)).toEqual([undefined, 'heavy, needs Dexterity 13']);
  });
});

describe.runIf(process.env.INTEGRATION)('carrying', () => {
  it('counts the pack against Strength × 15', async () => {
    const { s } = await sheet('2014', { classes: [['Fighter|PHB', 1]], species: 'Halfling|PHB', scores: { str: 10 }, items: [['Chain Mail|PHB', 1], ['Dagger|PHB', 2]] });
    expect([s.carry.weight, s.carry.capacity, s.carry.max]).toEqual([57 + s.coins.gp / 50, 150, 300]);
    expect(carryLine(s.carry)).toMatch(/^[\d.]+ lb of 150 lb \(push, drag or lift 300 lb\)$/);
    expect(s.gearNotes.filter((n) => /You carry/.test(n))).toEqual([]);
  });

  it('warns when it’s too much', async () => {
    // The armor, and 55 gold pieces at 50 to the pound.
    const { s } = await sheet('2024', { classes: [['Wizard|XPHB', 1]], scores: { str: 4 }, items: [['Plate Armor|XPHB', 1]] });
    expect(s.gearNotes.find((n) => /You carry/.test(n))).toBe('You carry 66.1 lb, but you can carry only 60 lb.');
  });

  it('a big frame carries more', async () => {
    const cap = async (ed: Ed, o: Setup) => (await sheet(ed, { scores: { str: 10 }, ...o })).s.carry.capacity;
    expect(await cap('2024', { classes: [['Fighter|XPHB', 1]], species: 'Goliath|XPHB' })).toBe(300);
    expect(await cap('2014', { classes: [['Fighter|PHB', 1]], species: 'Firbolg|MPMM', books: ['MPMM'] })).toBe(300);
    const bear = (aspect: string) => cap('2014', { classes: [['Barbarian|PHB', 6, 'Path of the Totem Warrior|PHB']], pick: [aspect] });
    expect([await bear('Bear'), await bear('Wolf')]).toEqual([300, 150]);
  });
});
