import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { parseProfSentence, traitArmor, traitProfs } from '../rules/speciesText';
import { realData } from './realData';

const CM = 'collection/Avantris; Crooked Moon.json';

describe('proficiencies in species text', () => {
  it('reads plain grants and choices', () => {
    expect(parseProfSentence('You gain proficiency in the {@skill Performance|XPHB} skill or with one kind of {@item Musical Instrument|XPHB}.')).toEqual({
      mode: 'or',
      parts: [{ cat: 'skill', fixed: ['performance'] }, { cat: 'tool', choose: { from: ['anyMusicalInstrument'], count: 1 } }],
    });
    expect(parseProfSentence('You have proficiency in the Perception skill, and you have Advantage on checks that rely on smell.')?.parts).toEqual([{ cat: 'skill', fixed: ['perception'] }]);
    expect(parseProfSentence('You gain proficiency in two of the following skills: Deception, Insight, or Sleight of Hand.')?.parts).toEqual([{ cat: 'skill', choose: { from: ['deception', 'insight', 'sleight of hand'], count: 2 } }]);
    expect(parseProfSentence('You gain proficiency in the Nature and Survival skills.')?.parts).toEqual([{ cat: 'skill', fixed: ['nature', 'survival'] }]);
  });

  it('leaves temporary, conditional, unknown and later-level ones alone', () => {
    for (const s of [
      'When you finish a long rest, you gain proficiency with a skill, a tool, or learn one language of your choice until you next finish a long rest.',
      'If you have proficiency in the Animal Handling skill, you can add your proficiency bonus to the damage.',
      'You gain proficiency in the Piloting skill.',
      'You gain proficiency in one skill or two tools of your choice.',
      'You have proficiency with the longsword.',
    ])
      expect(parseProfSentence(s)).toBeNull();
    expect(traitProfs({ entries: ['At 5th level your eyes sharpen. You gain proficiency in the Perception skill.'] })).toEqual([]);
  });
});

describe('natural armor in species text', () => {
  const of = (...entries: string[]) => traitArmor({ entries });

  it('reads the ways the books put it', () => {
    expect(of("When you aren't wearing armor, your base AC is 13 + Dexterity modifier. A shield's benefits apply as normal while you use your natural armor.")).toEqual({ base: 13, abilities: ['dex'], noArmor: false });
    expect(of('In addition, when you are wearing no armor, your AC is equal to 11 + your Dexterity modifier.')).toEqual({ base: 11, abilities: ['dex'], noArmor: false });
    expect(of("When you aren't wearing armor, your AC is 12 + your Constitution modifier.")).toEqual({ base: 12, abilities: ['con'], noArmor: false });
    expect(of("While you aren't wearing armor, your carapace gives you a base Armor Class of 13 + your Dexterity modifier.", 'As an action, you can change the color of your carapace.')).toEqual({ base: 13, abilities: ['dex'], noArmor: false });
    expect(of("Your shell provides you a base AC of 17 (your Dexterity modifier doesn't affect this number). You can't wear light, medium, or heavy armor.")).toEqual({ base: 17, abilities: [], noArmor: true });
  });

  it('leaves bonuses, temporary effects and choices alone', () => {
    for (const s of [
      'Your scales function as natural armor, granting you a +3 bonus to Armor Class.',
      'As an action you harden your skin. Until you move, your base AC is 18.',
      "For 1 minute, while you aren't wearing armor, your AC is 15 + your Dexterity modifier.",
      "While you aren't wearing armor, your AC is 13 + your Dexterity or Constitution modifier.",
      'You can build a clockwork device (AC 5, 1 hp).',
    ])
      expect(of(s)).toBeNull();
  });
});

describe.runIf(process.env.INTEGRATION)('natural armor on a character', () => {
  const ac = async (species: string, gear: string[] = [], cls = 'Fighter|PHB') => {
    const base = defaultSettings('2014');
    const settings = { ...base, sources: [...base.sources, species.split('|')[1]] };
    const c = newCharacter(settings);
    c.species = species;
    c.classes = [{ ref: cls }];
    c.levels = [{ cls }];
    c.abilities.base = { str: 10, dex: 14, con: 16, int: 10, wis: 18, cha: 10 };
    c.equipment.extra = gear.map((name) => ({ name, ref: `${name}|PHB`, qty: 1 }));
    const s = derive(c, makeView(await realData(), settings));
    return [s.ac, s.acNote];
  };

  it('counts for every official species that has it', async () => {
    const got = await Promise.all(['Tortle|MPMM', 'Tortle|TTP', 'Lizardfolk|MPMM', 'Lizardfolk|VGM', 'Locathah|LR', 'Loxodon|GGR', 'Thri-kreen|AAG', 'Autognome|AAG', 'Goblin|PSZ'].map((x) => ac(x)));
    expect(got).toEqual([
      [17, 'Natural Armor'],
      [17, 'Natural Armor'],
      [15, 'Natural Armor'],
      [15, 'Natural Armor'],
      [14, 'Natural Armor'],
      [16, 'Natural Armor'], // 12 + Constitution, which Loxodons raise to 18
      [15, 'Chameleon Carapace'],
      [15, 'Armored Casing'],
      [13, 'Grit'],
    ]);
  });

  it('works with shields and armor as the book says', async () => {
    expect(await ac('Tortle|MPMM', ['Shield'])).toEqual([19, 'Natural Armor + Shield']);
    expect(await ac('Tortle|MPMM', ['Plate Armor'])).toEqual([17, 'Natural Armor']); // can't wear it
    expect(await ac('Lizardfolk|MPMM', ['Leather Armor'])).toEqual([15, 'Natural Armor']); // its own is better than 13
    expect(await ac('Lizardfolk|MPMM', ['Plate Armor'])).toEqual([18, 'Plate Armor']);
    expect(await ac('Lizardfolk|DMG')).toEqual([15, 'Unarmored + Natural Armor']); // a bonus, not a formula
    expect(await ac('Lizardfolk|MPMM', [], 'Monk|PHB')).toEqual([16, 'Unarmored Defense']); // the better one, never both
  });
});

describe.runIf(process.env.INTEGRATION)('species proficiencies on a character', () => {
  const rogue = async (species: string, edition: '2014' | '2024', brew: string[] = []) => {
    const data = await realData(brew);
    const base = defaultSettings(edition);
    const settings = { ...base, homebrew: brew, sources: [...base.sources, species.split('|')[1]] };
    const cls = edition === '2024' ? 'Rogue|XPHB' : 'Rogue|PHB';
    const c = newCharacter(settings);
    c.species = species;
    c.classes = [{ ref: cls }];
    c.levels = [{ cls }];
    // The 2014 Rogue first picks "two skills" or "one skill and thieves' tools".
    if (edition === '2014') c.choices[`cls:${cls}:L1:Expertise:fd:expertise:alt`] = ['0'];
    return { c, get: () => derive(c, makeView(data, settings)) };
  };
  const expertise = (s: ReturnType<typeof derive>) => s.analysis.specs.find((x) => x.profCat === 'expertise')!;
  const species = (s: ReturnType<typeof derive>) => s.analysis.specs.filter((x) => x.step === 'species' && ['skill', 'tool', 'mixed'].includes(x.profCat ?? '')).map((x) => x.id);

  for (const [edition, source] of [['2024', 'CrookedMoon24'], ['2014', 'CrookedMoon14']] as const)
    it(`Relicborn: Performance or an instrument, usable for Expertise (${edition})`, async () => {
      const { c, get } = await rogue(`Relicborn|${source}`, edition, [CM]);
      const id = 'species:text:Soul of Revelry:0';
      const spec = get().analysis.specs.find((x) => x.id === id)!;
      expect(spec.count).toBe(1);
      expect(spec.options.map((o) => o.value)).toEqual(expect.arrayContaining(['skill:performance', 'tool:lute']));
      expect(expertise(get()).options.find((o) => o.value === 'performance')?.hidden).toBe(true);
      c.choices[id] = ['skill:performance'];
      expect(expertise(get()).options.find((o) => o.value === 'performance')).toMatchObject({ hidden: false, disabled: false });
      c.choices[expertise(get()).id] = ['performance'];
      expect(get().skills.find((x) => x.name === 'performance')).toMatchObject({ prof: true, expertise: true });
      c.choices[id] = ['tool:lute'];
      expect(get().analysis.grants.tools.has('lute')).toBe(true);
      expect(get().skills.find((x) => x.name === 'performance')).toMatchObject({ prof: false, expertise: false });
    });

  it('Plagueborn (2024) picks one skill, as its text says', async () => {
    const { get } = await rogue('Plagueborn|CrookedMoon24', '2024', [CM]);
    const specs = get().analysis.specs.filter((x) => x.step === 'species' && x.profCat === 'skill');
    expect(specs.map((x) => [x.count, x.options.map((o) => o.value)])).toEqual([[1, ['deception', 'stealth']]]);
  });

  it('official species: Dhampir, Khoravar, and no doubles where the data already has it', async () => {
    const dhampir = (await rogue('Dhampir|VRGR', '2014')).get().analysis.specs.filter((x) => x.step === 'species' && x.profCat === 'skill');
    expect(dhampir.map((x) => x.count)).toEqual([2]);
    expect(species((await rogue('Khoravar|EFA', '2024')).get())).toEqual(['species:text:Skill Versatility:0']);
    expect(species((await rogue('Human|XPHB', '2024')).get())).toEqual(['species:skills:skill:0']);
    expect(species((await rogue('Bogborn|CrookedMoon24', '2024', [CM])).get())).toEqual(['species:skills:skill:0']);
  });

  it('Githyanki (Mordenkainen\'s) chooses a skill or tool', async () => {
    const { c, get } = await rogue('Gith|MTF', '2014');
    c.speciesVariant = 'Githyanki|MTF';
    const spec = get().analysis.specs.find((x) => x.id === 'species:stl')!;
    expect(spec.label).toBe('Choose 1 skill or tool');
    c.choices['species:stl'] = ['skill:arcana'];
    expect(get().skills.find((x) => x.name === 'arcana')?.prof).toBe(true);
  });
});
