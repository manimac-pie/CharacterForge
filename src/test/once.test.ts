import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('feats and options you can take once', () => {
  const fighter = async (edition: '2014' | '2024', levels: number, subclass?: string) => {
    const base = defaultSettings(edition);
    const settings = { ...base, sources: [...new Set([...base.sources, 'TCE'])] };
    const view = makeView(await realData(), settings);
    const cls = edition === '2024' ? 'Fighter|XPHB' : 'Fighter|PHB';
    const c = newCharacter(settings);
    c.classes = [{ ref: cls, subclass }];
    c.levels = Array.from({ length: levels }, () => ({ cls }));
    const feat = (lvl: number, ref: string) => {
      const id = `cls:${cls}:L${lvl}:Ability Score Improvement`;
      if (edition === '2014') c.choices[id] = ['feat'];
      c.choices[`${id}:feat`] = [ref];
      return `${id}:feat`;
    };
    const get = () => derive(c, view);
    const spec = (id: string) => get().analysis.specs.find((s) => s.id === id)!;
    return { c, cls, feat, get, spec };
  };

  for (const [edition, src] of [['2014', 'PHB'], ['2024', 'XPHB']] as const)
    it(`flags the same feat twice, unless it's repeatable (${edition})`, async () => {
      const { feat, get, spec } = await fighter(edition, 8);
      const four = feat(4, `Sentinel|${src}`);
      const six = feat(6, `Elemental Adept|${src}`);
      expect(spec(six).options.find((o) => o.value === `Sentinel|${src}`)?.disabled).toBe(true);
      feat(6, `Sentinel|${src}`);
      const flagged = () => get().warnings.filter((w) => /can only be taken once/.test(w.text)).map((w) => w.spec);
      expect(flagged()).toEqual([six]);
      feat(4, `Elemental Adept|${src}`);
      feat(6, `Elemental Adept|${src}`);
      expect(flagged()).toEqual([]);
      expect(spec(four).options.find((o) => o.value === `Elemental Adept|${src}`)?.disabled).toBeFalsy();
    });

  it('a feat from your background counts too', async () => {
    const { c, get, spec } = await fighter('2024', 1);
    c.species = 'Human|XPHB';
    c.background = 'Criminal|XPHB'; // Alert
    const id = get().analysis.specs.find((s) => s.step === 'species' && s.kind === 'feat')!.id;
    expect(spec(id).options.find((o) => o.value === 'Alert|XPHB')?.disabled).toBe(true);
    expect(spec(id).options.find((o) => o.value === 'Skilled|XPHB')?.disabled).toBeFalsy();
  });

  it('a 2014 Champion chooses two different Fighting Styles', async () => {
    const { c, cls, get, spec } = await fighter('2014', 10, 'Champion|PHB');
    const ids = get().analysis.specs.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    c.choices[`cls:${cls}:of:Fighting Style`] = ['Defense|PHB'];
    expect(spec(`cls:${cls}:of:sub:Fighting Style`).options.find((o) => o.value === 'Defense|PHB')?.disabled).toBe(true);
    c.choices[`cls:${cls}:of:sub:Fighting Style`] = ['Dueling|PHB'];
    expect(get().analysis.grants.optionalFeatures.map((o) => o.ref)).toEqual(['Defense|PHB', 'Dueling|PHB']);
  });

  it('Martial Adept, Fighting Initiate, Metamagic Adept and Eldritch Adept ask what you learn', async () => {
    const { c, feat, get, spec } = await fighter('2014', 8);
    for (const [ref, list, count] of [['Martial Adept|PHB', 'Maneuvers', 2], ['Fighting Initiate|TCE', 'Fighting Style', 1], ['Metamagic Adept|TCE', 'Metamagic', 2], ['Eldritch Adept|TCE', 'Eldritch Invocations', 1]] as const) {
      const id = `${feat(4, ref)}>${ref}:of:${list}`;
      expect(spec(id).count).toBe(count);
      expect(spec(id).options.length).toBeGreaterThan(count);
      if (list === 'Eldritch Invocations') expect(spec(id).options.every((o) => !o.entity!.prerequisite)).toBe(true);
      c.choices[id] = spec(id).options.slice(0, count).map((o) => o.value);
      expect(get().analysis.grants.optionalFeatures).toHaveLength(count);
    }
  });
});
