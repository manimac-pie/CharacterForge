import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { parseProfSentence, traitProfs } from '../rules/speciesText';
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
