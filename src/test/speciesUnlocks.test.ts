import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { type SpeciesUnlock, speciesSheetNotes, speciesUnlocks, traitLabel } from '../rules/speciesUnlocks';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('species unlocks at later levels', () => {
  const setup = async (edition: '2014' | '2024', species: string, variant?: string, choices: Record<string, string[]> = {}) => {
    const settings = defaultSettings(edition);
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.species = species;
    c.speciesVariant = variant;
    c.choices = { ...c.choices, ...choices };
    return speciesUnlocks(view, c);
  };
  const brief = (u: Awaited<ReturnType<typeof setup>>) => u.map((x) => `${x.level} ${x.trait}: ${x.spells.map((s) => `${s.tag} (${s.how})`).join(', ') || x.sentence}`);

  it('2024 Tiefling, Infernal Legacy: Hellish Rebuke at 3, Darkness at 5', async () => {
    const u = await setup('2024', 'Tiefling|XPHB', 'Tiefling; Infernal Legacy');
    console.log(brief(u));
    expect(u.map((x) => [x.level, x.trait, x.spells.map((s) => s.tag)])).toEqual([
      [3, 'Fiendish Legacy (Infernal)', ['{@spell Hellish Rebuke|XPHB}']],
      [5, 'Fiendish Legacy (Infernal)', ['{@spell Darkness|XPHB}']],
    ]);
    expect(u[0].spells[0].how).toBe('once per Long Rest without a spell slot');
  });

  it('2024 Aasimar, Dragonborn and Goliath: traits found from their book text', async () => {
    const a = await setup('2024', 'Aasimar|XPHB');
    console.log(brief(a));
    expect(a.map((x) => [x.level, x.trait])).toEqual([[3, 'Celestial Revelation']]);
    expect(a[0].sentence).toMatch(/character level 3/);
    expect((await setup('2024', 'Goliath|XPHB', 'Goliath; Cloud Giant Ancestry')).map((x) => [x.level, x.trait])).toEqual([[5, 'Large Form']]);
    const d = await setup('2024', 'Dragonborn|XPHB', 'Dragonborn (Red)');
    console.log(brief(d));
    expect(d.map((x) => [x.level, x.trait])).toContainEqual([5, 'Draconic Flight']);
  });

  it('species with nothing later and 2014 Tiefling', async () => {
    expect(await setup('2024', 'Human|XPHB')).toEqual([]);
    const t = await setup('2014', 'Tiefling|PHB', '|PHB');
    console.log(brief(t));
    expect(t.map((x) => [x.level, x.trait])).toEqual([[3, 'Infernal Legacy'], [5, 'Infernal Legacy']]);
  });
});

describe('speciesSheetNotes', () => {
  const how = 'once per Long Rest without a spell slot';
  const unlocks: SpeciesUnlock[] = [
    { level: 3, trait: 'Fiendish Legacy (Infernal)', entries: [], spells: [{ tag: '{@spell Hellish Rebuke|XPHB}', how }] },
    { level: 5, trait: 'Fiendish Legacy (Infernal)', entries: [], spells: [{ tag: '{@spell Darkness|XPHB}', how }] },
    { level: 5, trait: 'Large Form', entries: [], spells: [], whole: true },
  ];
  it('marks traits not reached yet and lists spells still to come', () => {
    const n = speciesSheetNotes(unlocks, 1);
    expect(traitLabel('Large Form', n)).toBe('Large Form (level 5)');
    expect(n.spellLines).toEqual([{ trait: 'Fiendish Legacy (Infernal)', text: 'Hellish Rebuke from level 3; Darkness from level 5' }]);
    expect(n.restSpells).toEqual([]);
  });
  it('gives the short version once the spells are unlocked', () => {
    expect(speciesSheetNotes(unlocks, 3).spellLines[0].text).toBe(`Hellish Rebuke (${how}); Darkness from level 5`);
    const n = speciesSheetNotes(unlocks, 5);
    expect(n.spellLines[0].text).toBe(`Hellish Rebuke, Darkness (each ${how})`);
    expect(n.restSpells).toEqual([{ name: 'Hellish Rebuke', rest: 'Long' }, { name: 'Darkness', rest: 'Long' }]);
    expect(traitLabel('Large Form', n)).toBe('Large Form');
  });
});
