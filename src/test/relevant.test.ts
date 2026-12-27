import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { buildReference } from '../io/reference';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { type RelevantFor, relevant, sentences } from '../rules/relevant';
import { realData } from './realData';

const at = (level: number, o: Partial<RelevantFor> = {}): RelevantFor => ({ level, find: () => undefined, ...o });

describe('relevant', () => {
  it('splits sentences without breaking tags and brackets', () => {
    expect(sentences('Take {@damage 1d6} damage. You (Really. Yes.) can. {@b So} it goes.')).toEqual(['Take {@damage 1d6} damage.', 'You (Really. Yes.) can.', '{@b So} it goes.']);
  });

  it('leaves out levels that are still to come, with what goes on about them', () => {
    const text = 'You can use this twice. When you reach level 9, you can fly. Once you do so, you must land.';
    expect(relevant('X', [text], at(8))).toEqual(['You can use this twice.']);
    expect(relevant('X', [text], at(9))).toEqual([text]);
    const later = ['Starting at character level 5, you can grow. For that duration, you have Advantage.', 'Once on each of your turns while grown, you can deal extra damage.'];
    expect(relevant('X', later, at(4))).toEqual([]);
    expect(relevant('X', later, at(5))).toEqual(later);
  });

  it('leaves out choosing and what the sheet already has, but not choices made in play', () => {
    expect(relevant('X', ['You gain proficiency in one skill of your choice.', 'Your Strength score increases by 1, to a maximum of 20.'], at(5))).toEqual([]);
    expect(relevant('X', ['Whenever you gain a level in this class, you can replace one of the spells you know with another.'], at(5))).toEqual([]);
    const play = ['When you hit a creature, choose one of the following damage types: fire or cold.'];
    expect(relevant('X', play, at(5))).toEqual(play);
  });

  it('keeps a choice the next sentence points back at', () => {
    const text = 'Choose a level 1 spell from the Cleric spell list. You always have that spell prepared.';
    expect(relevant('X', [text], at(1))).toEqual([text]);
  });

  it('leaves out table rows above the level', () => {
    const table = (cell: (n: number) => string) => ({ type: 'table', colLabels: ['Cleric Level', 'Prepared'], rows: [1, 5, 9].map((n) => [String(n), cell(n)]) });
    const rows = (t: unknown) => (t as { rows: string[][] }).rows.map((r) => r[0]);
    // Spells add up; the strongest beast you can turn into is only the last row.
    expect(rows(relevant('X', [table((n) => `{@spell Bless${n}}`)], at(5))[0])).toEqual(['1', '5']);
    expect(rows(relevant('X', [table((n) => `CR ${n}`)], at(5))[0])).toEqual(['5']);
  });

  it('leaves out an opening line without a rule, unless it is all there is or the rest needs it', () => {
    expect(relevant('X', ['In battle, you fight with primal ferocity. You can rage as a Bonus Action.'], at(1))).toEqual(['You can rage as a Bonus Action.']);
    expect(relevant('X', ['Your fury burns tirelessly.'], at(1))).toEqual(['Your fury burns tirelessly.']);
    const page = 'A new page appears in your book. A creature can write its name on that page.';
    expect(relevant('X', [page], at(1))).toEqual([page]);
  });

  it('fills in the features a feature is made of', () => {
    const find = () => ({ name: 'Turn Undead', entries: ['As a Magic action, you turn them.'] });
    expect(relevant('Channel Divinity', [{ type: 'refClassFeature', classFeature: 'x' }], at(2, { find }))).toEqual([{ type: 'entries', name: 'Turn Undead', entries: ['As a Magic action, you turn them.'] }]);
  });
});

describe.runIf(process.env.INTEGRATION)('features & traits pages', () => {
  const pages = async (edition: '2014' | '2024', species: string, cls: string, subclass: string, level: number, choices: Record<string, string[]> = {}) => {
    const settings = defaultSettings(edition);
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.species = species;
    c.classes = [{ ref: cls, subclass }];
    c.levels = Array.from({ length: level }, () => ({ cls }));
    c.abilities.base = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
    c.choices = { ...c.choices, ...choices };
    const text: Record<string, string> = {};
    for (const g of buildReference(derive(c, view)).featureGroups) for (const i of g.items) text[i.name] = i.blocks.map((b) => b.runs.map((r) => r.t).join('')).join('\n');
    return text;
  };

  it('2024 Cleric 5: effects in full, nothing about building the character', async () => {
    const p = await pages('2024', 'Goliath|XPHB', 'Cleric|XPHB', 'Life Domain|XPHB', 5);
    expect(Object.keys(p)).not.toContain('Ability Score Improvement');
    expect(p['Channel Divinity']).toMatch(/Divine Spark\. As a Magic action/);
    expect(p['Channel Divinity']).toMatch(/Turn Undead\. As a Magic action/);
    expect(p.Spellcasting).toMatch(/Holy Symbol as a Spellcasting Focus/);
    expect(p.Spellcasting).not.toMatch(/Cleric Features table|gain a Cleric level/);
    expect(p['Life Domain Spells']).toMatch(/Revivify/);
    expect(p['Life Domain Spells']).not.toMatch(/Death Ward|Greater Restoration/);
  });

  it('a species trait that starts later is not there yet', async () => {
    expect(Object.keys(await pages('2024', 'Goliath|XPHB', 'Cleric|XPHB', 'Life Domain|XPHB', 4))).not.toContain('Large Form');
    expect(Object.keys(await pages('2024', 'Goliath|XPHB', 'Cleric|XPHB', 'Life Domain|XPHB', 5))).toContain('Large Form');
  });

  it('2014 Cleric 8: only the newest Destroy Undead', async () => {
    const names = Object.keys(await pages('2014', 'Human|PHB', 'Cleric|PHB', 'Life Domain|PHB', 8));
    expect(names.filter((n) => n.startsWith('Destroy Undead'))).toEqual(['Destroy Undead (CR 1)']);
  });

  it('2014 Storm Herald: the environment picked, not the others', async () => {
    const p = await pages('2014', 'Human|PHB', 'Barbarian|PHB', 'Path of the Storm Herald|XGE', 3, { 'cls:Barbarian|PHB:L3:Storm Aura:opt0': ['Desert'] });
    expect(p['Storm Aura: Desert']).toMatch(/fire damage/);
    expect(Object.values(p).join('\n')).not.toMatch(/lightning damage|temporary hit points/);
  });
});
