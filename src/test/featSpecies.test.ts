import { describe, expect, it } from 'vitest';
import { featEntries } from '../data/featText';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe("a feat's ability score increase, as the book prints it", () => {
  const choose = (from: string[], more = {}) => [{ choose: { from, amount: 1 }, ...more }];

  it('is the first point of a 2014 list', () => {
    expect(featEntries({ ability: choose(['dex', 'int', 'wis', 'cha']), entries: ['Intro:', { type: 'list', items: ['Reroll.'] }] })).toEqual([
      'Intro:',
      { type: 'list', items: ['Increase your Dexterity, Intelligence, Wisdom, or Charisma score by 1, to a maximum of 20.', 'Reroll.'] },
    ]);
  });

  it('is the first named benefit in 2024, up to 30 for a boon', () => {
    const six = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
    expect(featEntries({ ability: choose(six, { max: 30 }), entries: ['Intro.', { type: 'entries', name: 'Fate', entries: ['…'] }] })[1]).toEqual({
      type: 'entries',
      name: 'Ability Score Increase',
      entries: ['Increase one ability score of your choice by 1, to a maximum of 30.'],
    });
  });

  it("isn't said twice, or when there is none", () => {
    const said = ['Increase your Strength score by 1, to a maximum of 20.'];
    expect(featEntries({ ability: [{ str: 1 }], entries: said })).toBe(said);
    expect(featEntries({ entries: said })).toBe(said);
  });
});

describe.runIf(process.env.INTEGRATION)('feats for a species', () => {
  const ASI = 'cls:Rogue|XPHB:L4:Ability Score Improvement:feat';
  const setup = async (species: string, variant = '', choices: Record<string, string[]> = {}) => {
    const base = defaultSettings('2024');
    const view = makeView(await realData(), { ...base, sources: [...base.sources, 'XGE', 'MTF', 'MPMM', 'EFA', 'SCAG', 'TCE'] });
    const c = newCharacter(view.settings);
    Object.assign(c, { species, speciesVariant: variant, classes: [{ ref: 'Rogue|XPHB' }], levels: Array.from({ length: 4 }, () => ({ cls: 'Rogue|XPHB' })) });
    Object.assign(c.choices, choices);
    const sheet = derive(c, view);
    const options = sheet.analysis.specs.find((x) => x.id === ASI)!.options;
    /** What the list says beside the feat, or undefined when it isn't offered. */
    const says = (feat: string) => options.filter((o) => o.label === feat && !o.hidden).map((o) => o.detail)[0];
    return { sheet, options, says };
  };

  it('say what they require until you have a species', async () => {
    const { says } = await setup('');
    expect(says('Elven Accuracy')).toBe('Requires Elf or Half-Elf');
    expect(says('Drow High Magic')).toBe('Requires Elf (Drow)');
    expect(says('Squat Nimbleness')).toBe('Requires Dwarf or a Small race');
  });

  it.each([
    ['Human|XPHB', '', undefined],
    ['Orc|XPHB', '', undefined],
    ['Custom Lineage|TCE', '', undefined],
    ['Elf|XPHB', 'Elf; Drow Lineage', 'XGE'],
    ['Half-Elf|PHB', '', 'XGE'],
    // "You are also considered an elf"; also known as half-elves
    ['Sea Elf|MPMM', '', 'XGE'],
    ['Khoravar|EFA', '', 'XGE'],
  ])('Elven Accuracy for %s %s: %s', async (species, variant, expected) => {
    expect((await setup(species, variant)).says('Elven Accuracy')).toBe(expected);
  });

  it('look at the lineage', async () => {
    const drow = async (species: string, variant?: string) => (await setup(species, variant)).says('Drow High Magic');
    expect(await drow('Elf|XPHB', 'Elf; Drow Lineage')).toBe('XGE');
    expect(await drow('Elf|PHB', 'Drow|PHB')).toBe('XGE');
    expect(await drow('Elf|XPHB')).toBe('Requires Elf (Drow)');
    expect(await drow('Elf|XPHB', 'Elf; Wood Elf Lineage')).toBeUndefined();
    expect(await drow('Half-Elf|PHB', 'Variant; Drow Descent|SCAG')).toBeUndefined();
  });

  it('look at the size', async () => {
    const squat = async (species: string, size?: string) => (await setup(species, '', size ? { 'species:size': [size] } : {})).says('Squat Nimbleness');
    expect(await squat('Gnome|XPHB')).toBe('XGE');
    expect(await squat('Human|XPHB', 'S')).toBe('XGE');
    expect(await squat('Human|XPHB', 'M')).toBeUndefined();
    expect(await squat('Human|XPHB')).toBe('Requires Dwarf or a Small race');
  });

  it('are flagged when you picked one before your species', async () => {
    const { sheet, options } = await setup('Human|XPHB', '', { [ASI]: ['Elven Accuracy|XGE'] });
    expect(options.find((o) => o.label === 'Elven Accuracy')).toMatchObject({ hidden: false, problem: 'Elven Accuracy requires Elf or Half-Elf, choose a different feat' });
    expect(sheet.warnings.filter((w) => w.spec === ASI)).toHaveLength(1);
  });
});
