import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

const INV = 'cls:Warlock|XPHB:of:Eldritch Invocations';
const CANTRIPS = 'spells:Warlock|XPHB:cantrips';

describe.runIf(process.env.INTEGRATION)('things you can take again with a different pick', () => {
  const build = async (cls: string, level: number) => {
    const settings = defaultSettings(cls.endsWith('XPHB') ? '2024' : '2014');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: cls }];
    c.levels = Array.from({ length: level }, () => ({ cls }));
    const get = () => derive(c, view);
    const spec = (id: string) => get().analysis.specs.find((s) => s.id === id);
    const labels = (id: string) => spec(id)?.options.map((o) => o.label);
    const off = (id: string) => spec(id)?.options.filter((o) => o.disabled).map((o) => o.label);
    const inv = () => labels(INV)!.filter((l) => /^(Agonizing|Eldritch Spear|Lessons|Devil's)/.test(l));
    return { c, get, spec, labels, off, inv };
  };

  it('Agonizing Blast twice, for two different cantrips', async () => {
    const { c, get, spec, labels, off, inv } = await build('Warlock|XPHB', 5);
    expect(inv().filter((l) => l.startsWith('Agonizing'))).toEqual(['Agonizing Blast']);
    c.choices[CANTRIPS] = ['Eldritch Blast|XPHB', 'Poison Spray|XPHB', 'Mage Hand|XPHB'];
    c.choices[INV] = ['Agonizing Blast|XPHB', "Devil's Sight|XPHB"];
    expect(inv().filter((l) => /^(Agonizing|Devil)/.test(l))).toEqual(['Agonizing Blast', 'Agonizing Blast (2)', "Devil's Sight"]);
    c.choices[INV] = ['Agonizing Blast|XPHB', 'Agonizing Blast|XPHB#2'];
    const [one, two] = ['Agonizing Blast|XPHB', 'Agonizing Blast|XPHB#2'].map((v) => `${INV}>${v}:cantrip`);
    expect(labels(one)).toEqual(['Eldritch Blast', 'Poison Spray']); // no Mage Hand: it deals no damage
    c.choices[one] = ['Eldritch Blast|XPHB'];
    expect(off(two)).toEqual(['Eldritch Blast']);
    c.choices[two] = ['Eldritch Blast|XPHB'];
    expect(spec(two)!.options[0].problem).toContain('choose a different one');
    c.choices[two] = ['Poison Spray|XPHB'];
    expect(get().features.map((f) => f.name).filter((n) => n.startsWith('Agonizing'))).toEqual(['Agonizing Blast (Eldritch Blast)', 'Agonizing Blast (Poison Spray)']);
    expect(get().warnings.filter((w) => /Agonizing/.test(w.text))).toEqual([]);
  });

  it('each invocation lists only the cantrips it works with', async () => {
    const { c, get, labels } = await build('Warlock|XPHB', 9);
    c.choices[INV] = ['Eldritch Spear|XPHB', 'Repelling Blast|XPHB', 'Agonizing Blast|XPHB'];
    expect(get().warnings.filter((w) => /needs a Warlock cantrip/.test(w.text))).toHaveLength(3);
    c.choices[CANTRIPS] = ['Eldritch Blast|XPHB', 'Chill Touch|XPHB', 'Toll the Dead|XPHB'];
    expect(labels(`${INV}>Eldritch Spear|XPHB:cantrip`)).toEqual(['Eldritch Blast', 'Toll the Dead']); // Chill Touch is touch range
    expect(labels(`${INV}>Repelling Blast|XPHB:cantrip`)!.sort()).toEqual(['Chill Touch', 'Eldritch Blast']); // Toll the Dead is a save
    // Pact of the Tome: cantrips of any list count as Warlock's.
    c.choices[INV].push('Pact of the Tome|XPHB');
    c.choices[`${INV}>Pact of the Tome|XPHB:spells:known:_:0`] = ['Fire Bolt|XPHB', 'Light|XPHB'];
    expect(labels(`${INV}>Agonizing Blast|XPHB:cantrip`)).toContain('Fire Bolt');
    expect(labels(`${INV}>Agonizing Blast|XPHB:cantrip`)).not.toContain('Light');
  });

  it('Lessons of the First Ones gives an Origin feat, a different one each time', async () => {
    const { c, get, off } = await build('Warlock|XPHB', 5);
    c.choices[INV] = ['Lessons of the First Ones|XPHB', 'Lessons of the First Ones|XPHB#2'];
    const [one, two] = ['', '#2'].map((n) => `${INV}>Lessons of the First Ones|XPHB${n}:fp:Origin Feat`);
    c.choices[one] = ['Skilled|XPHB'];
    expect(get().analysis.grants.feats.map((f) => f.ref)).toEqual(['Skilled|XPHB']);
    expect(off(two)).toContain('Skilled');
    c.choices[two] = ['Tough|XPHB'];
    expect(get().analysis.grants.feats.map((f) => f.ref)).toEqual(['Skilled|XPHB', 'Tough|XPHB']);
  });

  for (const src of ['PHB', 'XPHB'])
    it(`Elemental Adept asks for a damage type, a different one each time (${src})`, async () => {
      const { c, get, labels, off } = await build(`Wizard|${src}`, 8);
      const [four, eight] = [4, 8].map((l) => {
        const base = `cls:Wizard|${src}:L${l}:Ability Score Improvement`;
        if (src === 'PHB') c.choices[base] = ['feat'];
        c.choices[`${base}:feat`] = [`Elemental Adept|${src}`];
        return `${base}:feat>Elemental Adept|${src}:fd:choose`;
      });
      expect(labels(four)).toEqual(['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']);
      c.choices[four] = ['Fire'];
      expect(off(eight)).toEqual(['Fire']);
      c.choices[eight] = ['Cold'];
      expect(get().features.map((f) => f.name).filter((n) => /^Elemental/.test(n))).toEqual(['Elemental Adept (Fire)', 'Elemental Adept (Cold)']);
    });
});
