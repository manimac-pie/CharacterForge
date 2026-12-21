import { describe, expect, it } from 'vitest';
import type { Ability } from '../data/util';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import type { ClassState } from '../rules/analyze';
import { derive } from '../rules/derive';
import { classResources, resourceFor, resourceLine } from '../rules/resources';
import { realData } from './realData';

const MODS: Record<Ability, number> = { str: 3, dex: 0, con: 2, int: 0, wis: 1, cha: 3 };

describe.runIf(process.env.INTEGRATION)('class resources from the class tables', () => {
  const state = async (name: string, source: string, level: number): Promise<ClassState> => {
    const data = await realData();
    const cls = data.classes.find((c: { name: string; source: string }) => c.name === name && c.source === source);
    return { ref: `${name}|${source}`, cls, level, isFirst: true };
  };
  const lines = async (name: string, source: string, level: number) => classResources([await state(name, source, level)], MODS).map(resourceLine);

  it('Paladin: Lay on Hands is five times the Paladin level', async () => {
    const l = await lines('Paladin', 'XPHB', 5);
    console.log(l);
    expect(l).toContain('Lay on Hands: 25 HP pool (Long Rest)');
    expect(l).toContain('Channel Divinity: 2 uses (Long Rest; 1 back on a Short Rest)');
    expect(await lines('Paladin', 'PHB', 3)).toEqual(['Lay on Hands: 15 HP pool (Long Rest)', 'Divine Sense: 4 uses (Long Rest)', 'Channel Divinity: 1 use (Short or Long Rest)']);
  });

  it('counts come from the class table columns', async () => {
    expect(await lines('Barbarian', 'XPHB', 3)).toEqual(['Rage: 3 uses (+2 damage; Long Rest; 1 back on a Short Rest)']);
    expect(await lines('Barbarian', 'PHB', 20)).toEqual(['Rage: Unlimited (+4 damage)']);
    expect(await lines('Monk', 'XPHB', 6)).toEqual(['Focus Points: 6 points (Short or Long Rest)']);
    expect(await lines('Cleric', 'XPHB', 18)).toEqual(['Channel Divinity: 4 uses (Long Rest; 1 back on a Short Rest)']);
    expect(await lines('Bard', 'XPHB', 5)).toEqual(['Bardic Inspiration: 3 uses (d8; Short or Long Rest)']);
    expect(await lines('Fighter', 'XPHB', 17)).toEqual([
      'Second Wind: 4 uses (1d10 + 17 HP; Long Rest; 1 back on a Short Rest)',
      'Action Surge: 2 uses (Short or Long Rest)',
      'Indomitable: 3 uses (Long Rest)',
    ]);
  });

  it('knows the next increase, and names a feature that exists in the book', async () => {
    const pal = classResources([await state('Paladin', 'XPHB', 5)], MODS);
    expect(pal.map((r) => [r.name, r.next])).toEqual([['Lay on Hands', { level: 6, count: 30 }], ['Channel Divinity', { level: 11, count: 3 }]]);
    expect(classResources([await state('Barbarian', 'PHB', 17)], MODS)[0].next).toEqual({ level: 20, count: undefined });
  });

  it('every resource finds its feature on a built character, in both editions', async () => {
    const data = await realData();
    for (const edition of ['2014', '2024'] as const) {
      const settings = defaultSettings(edition);
      const view = makeView(data, settings);
      const src = edition === '2024' ? 'XPHB' : 'PHB';
      for (const name of ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Sorcerer', 'Wizard']) {
        const ref = `${name}|${src}`;
        const sub = view.subclassesOf(view.findClass(ref))[0];
        const c = newCharacter(settings);
        c.classes = [{ ref, subclass: `${sub.name}|${sub.source}` }];
        c.levels = Array.from({ length: 20 }, () => ({ cls: ref }));
        const sheet = derive(c, view);
        for (const r of sheet.resources)
          expect(sheet.features.some((f) => resourceFor([r], name, f.level ?? 0, f.name)), `${ref}: ${r.feature.name} at ${r.feature.level}`).toBe(true);
        if (name !== 'Ranger' || edition === '2024') expect(sheet.resources.length, ref).toBeGreaterThan(0);
      }
    }
  });
});
