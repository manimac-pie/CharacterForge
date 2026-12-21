import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { CORE_SOURCES, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { isWeaponProficient } from '../rules/weapons';
import { realData } from './realData';

/** A level 3 character with a subclass from an extra book; `pick` fills the first options of the subclass feature's choices. */
async function build(cls: string, sub: string, feature: string, books: string[], edition: '2014' | '2024' = '2024', background?: string) {
  const settings = { ...defaultSettings(edition), sources: [...CORE_SOURCES[edition], ...books] };
  const view = makeView(await realData(), settings);
  const c = newCharacter(settings);
  c.classes = [{ ref: cls, subclass: sub }];
  c.levels = Array.from({ length: 3 }, () => ({ cls }));
  c.background = background;
  c.abilities.base = { str: 10, dex: 14, con: 10, int: 16, wis: 10, cha: 16 };
  const run = () => derive(c, view);
  expect(run().analysis.classes[0].sub?.name, `${sub} exists`).toBe(sub.split('|')[0]);
  const specs = () => run().analysis.specs.filter((x) => x.id.includes(`:${feature}:fd:`));
  return { c, view, run, specs, grants: () => run().analysis.grants };
}

const values = (s: { options: { value: string }[] }) => s.options.map((o) => o.value);

describe.runIf(process.env.INTEGRATION)('subclasses from extra books give their proficiencies', () => {
  it.each([
    ['Bard|XPHB', 'College of the Moon|FRHoF', 'Primal Lore', 'FRHoF', ['animal handling', 'insight', 'medicine', 'nature', 'perception', 'survival']],
    ['Fighter|XPHB', 'Banneret|FRHoF', 'Knightly Envoy', 'FRHoF', ['insight', 'intimidation', 'performance', 'persuasion']],
    ['Paladin|XPHB', 'Oath of the Noble Genies|FRHoF', "Genie's Splendor", 'FRHoF', ['acrobatics', 'intimidation', 'performance', 'persuasion']],
    ['Wizard|XPHB', 'Bladesinger|FRHoF', 'Training in War and Song', 'FRHoF', ['acrobatics', 'athletics', 'performance', 'persuasion']],
    ['Cleric|XPHB', 'Arcana Domain|AU', 'Student of Arcana', 'AU', ['arcana', 'history', 'insight', 'medicine', 'persuasion', 'religion']],
    ['Wizard|XPHB', 'Enchanter|AU', 'Enchanting Conversationalist', 'AU', ['deception', 'intimidation', 'persuasion']],
  ])('%s %s: one skill', async (cls, sub, feature, book, list) => {
    const { c, specs, run } = await build(cls, sub, feature, [book]);
    const spec = specs().find((x) => x.profCat === 'skill')!;
    expect(spec.count).toBe(1);
    expect(values(spec)).toEqual(list);
    c.choices[spec.id] = [list[0]];
    expect(run().skills.find((x) => x.name === list[0])?.prof).toBe(true);
  });

  it('Moon: Druidic; Banneret: a language', async () => {
    expect((await build('Bard|XPHB', 'College of the Moon|FRHoF', 'Primal Lore', ['FRHoF'])).grants().languages.has('Druidic')).toBe(true);
    expect((await build('Fighter|XPHB', 'Banneret|FRHoF', 'Knightly Envoy', ['FRHoF'])).specs().some((x) => x.profCat === 'language' && x.count === 1)).toBe(true);
  });

  it('Noble Genies: AC 10 + Dex + Cha without armor', async () => {
    const { run } = await build('Paladin|XPHB', 'Oath of the Noble Genies|FRHoF', "Genie's Splendor", ['FRHoF']);
    expect(run().ac).toBe(15);
  });

  it('Enchanter: Intelligence modifier on the chosen skill only', async () => {
    const { c, specs, run } = await build('Wizard|XPHB', 'Enchanter|AU', 'Enchanting Conversationalist', ['AU']);
    c.choices[specs()[0].id] = ['deception'];
    expect(run().skills.find((x) => x.name === 'deception')?.value).toBe(3 + 2 + 3);
    expect(run().skills.find((x) => x.name === 'persuasion')?.value).toBe(3);
  });

  it('Bladesinger: melee martial weapons that are not two-handed or heavy', async () => {
    const { grants, view } = await build('Wizard|XPHB', 'Bladesinger|FRHoF', 'Training in War and Song', ['FRHoF']);
    const ok = (n: string) => isWeaponProficient(grants().weapons, view.findItem(`${n}|XPHB`)!);
    expect(['Longsword', 'Rapier', 'Whip', 'Dagger'].map(ok)).toEqual([true, true, true, true]);
    expect(['Greatsword', 'Glaive', 'Longbow', 'Hand Crossbow'].map(ok)).toEqual([false, false, false, false]);
  });

  it('Spirits: playing cards and Guidance', async () => {
    const { run, grants, view } = await build('Bard|XPHB', 'College of Spirits|RHW', 'Channeler', ['RHW']);
    expect(grants().tools.has('playing cards')).toBe(true);
    expect(view.data.items.some((i) => i.name === 'Playing Cards')).toBe(true);
    expect(JSON.stringify(run().analysis.grants.alwaysSpells).toLowerCase()).toContain('guidance');
  });

  it('Reanimator: Alchemist\'s Supplies', async () => {
    const { grants } = await build('Artificer|EFA', 'Reanimator|RHW', "Reanimator's Skill Set", ['EFA', 'RHW']);
    expect(grants().tools.has("alchemist's supplies")).toBe(true);
  });

  it('Arcane Archer: Arcana and Nature, swapped only for a Fighter skill', async () => {
    const { grants, run } = await build('Fighter|XPHB', 'Arcane Archer|AU', 'Arcane Archer Lore', ['AU'], '2024', 'Sage|XPHB');
    expect(grants().skills.has('nature') && grants().skills.has('arcana')).toBe(true);
    const swap = run().analysis.specs.find((x) => x.id === 'dup:skill:arcana')!;
    expect(values(swap)).not.toContain('stealth');
    expect(values(swap)).toContain('athletics');
  });

  it('Mystic Brews: Performance and Brewer\'s Supplies', async () => {
    const { grants } = await build('Monk|XPHB', 'Warrior of Mystic Brews|WoW', 'Bonus Proficiencies', ['WoW']);
    expect(grants().skills.has('performance') && grants().tools.has("brewer's supplies")).toBe(true);
  });

  it.each([
    ['Solidarity Domain (PSA)|PSA', false],
    ['Strength Domain (PSA)|PSA', false],
    ['Zeal Domain (PSA)|PSA', true],
  ])('%s: heavy armor in both editions', async (sub, martial) => {
    for (const [cls, ed] of [['Cleric|PHB', '2014'], ['Cleric|XPHB', '2024']] as const) {
      const g = (await build(cls, sub, 'x', ['PSA'], ed)).grants();
      expect(g.armor.has('heavy'), `${cls} armor`).toBe(true);
      expect(g.weapons.has('martial'), `${cls} weapons`).toBe(martial);
    }
  });
});
