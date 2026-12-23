import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('manual hit points', () => {
  it('uses the typed hit die results, adds CON, and falls back to max / average', async () => {
    const data = await realData();
    const settings = { ...defaultSettings('2024'), hpMethod: 'manual' as const };
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Fighter|XPHB', hp: 7 }, { cls: 'Fighter|XPHB', hp: 3 }, { cls: 'Fighter|XPHB' }];
    c.abilities.base = { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 };
    const s = derive(c, makeView(data, settings));
    expect(s.hpPerLevel.map((l) => l.hp)).toEqual([7 + 2, 3 + 2, 6 + 2]);
    expect(s.hpPerLevel.map((l) => l.method)).toEqual(['manual', 'manual', 'average (not entered)']);
    c.levels[0].hp = undefined;
    expect(derive(c, makeView(data, settings)).hpPerLevel[0]).toMatchObject({ hp: 10 + 2, method: 'max (not entered)' });
  });
});
