import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('cantrips among the attacks', () => {
  const build = async (edition: '2014' | '2024', level: number, cantrips: string[], more: Record<string, string[]> = {}, sources: string[] = []) => {
    const base = defaultSettings(edition);
    const settings = { ...base, sources: [...base.sources, ...sources] };
    const cls = edition === '2024' ? 'Warlock|XPHB' : 'Warlock|PHB';
    const c = newCharacter(settings);
    c.classes = [{ ref: cls }];
    c.levels = Array.from({ length: level }, () => ({ cls }));
    c.abilities.base = { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16 };
    c.choices = { [`spells:${cls}:cantrips`]: cantrips, ...more };
    const s = derive(c, makeView(await realData(), settings));
    return s.attacks.filter((a) => a.cantrip).map((a) => [a.name, a.bonus, a.damage, a.notes]);
  };

  it('Eldritch Blast gets more beams, not more dice', async () => {
    const notes = (n: number) => `${n} beams, an attack roll for each`;
    for (const [edition, ref] of [['2014', 'Eldritch Blast|PHB'], ['2024', 'Eldritch Blast|XPHB']] as const) {
      expect(await build(edition, 1, [ref])).toEqual([['Eldritch Blast', '+5', '1d10 force', undefined]]);
      expect(await build(edition, 4, [ref])).toEqual([['Eldritch Blast', '+5', '1d10 force', undefined]]);
      expect(await build(edition, 5, [ref])).toEqual([['Eldritch Blast ×2', '+6', '1d10 force', notes(2)]]);
      expect(await build(edition, 11, [ref])).toEqual([['Eldritch Blast ×3', '+7', '1d10 force', notes(3)]]);
      expect(await build(edition, 17, [ref])).toEqual([['Eldritch Blast ×4', '+9', '1d10 force', notes(4)]]);
    }
  });

  it('Agonizing Blast adds Charisma to its cantrip only', async () => {
    const invocations = async (edition: '2014' | '2024', cls: string) => {
      const c = newCharacter(defaultSettings(edition));
      c.classes = [{ ref: cls }];
      c.levels = [{ cls }, { cls }];
      return derive(c, makeView(await realData(), c.settings)).analysis.specs.find((s) => s.kind === 'optfeature')!.id;
    };
    const id = await invocations('2024', 'Warlock|XPHB');
    const got = await build('2024', 2, ['Eldritch Blast|XPHB', 'Poison Spray|XPHB'], { [id]: ['Agonizing Blast|XPHB'], [`${id}>Agonizing Blast|XPHB:cantrip`]: ['Eldritch Blast|XPHB'] });
    expect(got.map((a) => a[2])).toEqual(['1d10 + 3 force', '1d12 poison']);
    const id14 = await invocations('2014', 'Warlock|PHB');
    expect((await build('2014', 2, ['Eldritch Blast|PHB', 'Chill Touch|PHB'], { [id14]: ['Agonizing Blast|PHB'] })).map((a) => a[2])).toEqual(['1d10 + 3 force', '1d8 necrotic']);
  });

  it('Toll the Dead, and nothing for cantrips that attack with a weapon', async () => {
    expect(await build('2024', 5, ['Toll the Dead|XPHB', 'True Strike|XPHB'])).toEqual([['Toll the Dead', 'DC 14', '2d8 necrotic', "Wisdom save, 2d12 if it's missing Hit Points"]]);
    expect(await build('2014', 1, ['Toll the Dead|XGE', 'Booming Blade|TCE', 'Mage Hand|PHB'], {}, ['XGE', 'TCE'])).toEqual([['Toll the Dead', 'DC 13', '1d8 necrotic', "Wisdom save, 1d12 if it's missing Hit Points"]]);
  });

  it('Shillelagh is an attack with the staff you carry', async () => {
    const druid = async (edition: '2014' | '2024', level: number, gear: string[]) => {
      const src = edition === '2024' ? 'XPHB' : 'PHB';
      const c = newCharacter(defaultSettings(edition));
      c.classes = [{ ref: `Druid|${src}` }];
      c.levels = Array.from({ length: level }, () => ({ cls: `Druid|${src}` }));
      c.abilities.base = { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 };
      c.choices = { [`spells:Druid|${src}:cantrips`]: [`Shillelagh|${src}`] };
      c.equipment.extra = gear.map((name) => ({ name, ref: `${name}|${src}`, qty: 1 }));
      const s = derive(c, makeView(await realData(), c.settings));
      return s.attacks.filter((a) => a.cantrip).map((a) => [a.name, a.bonus, a.damage]);
    };
    expect(await druid('2024', 1, ['Quarterstaff'])).toEqual([['Shillelagh (Quarterstaff)', '+5', '1d8 + 3 bludgeoning or force']]);
    expect(await druid('2024', 17, ['Quarterstaff'])).toEqual([['Shillelagh (Quarterstaff)', '+9', '2d6 + 3 bludgeoning or force']]);
    expect(await druid('2014', 17, ['Club'])).toEqual([['Shillelagh (Club)', '+9', '1d8 + 3 bludgeoning']]);
    expect(await druid('2024', 1, ['Dagger'])).toEqual([]);
  });
});
