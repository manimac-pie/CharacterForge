import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { parseCharacter } from '../io/json';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('proficiencies do not stack', () => {
  it('greys out skills you already have and flags a duplicate pick', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.background = 'Sage|XPHB';
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }];
    const id = 'cls:Wizard|XPHB:start:skills:skill:0';
    const spec = derive(c, view).analysis.specs.find((s) => s.id === id)!;
    const arcana = spec.options.find((o) => o.value === 'arcana')!;
    expect(arcana.disabled).toBe(true);
    expect(arcana.detail).toContain('Sage');
    expect(spec.options.find((o) => o.value === 'insight')!.disabled).toBeFalsy();
    c.choices[id] = ['arcana', 'insight'];
    const s = derive(c, view);
    expect(s.warnings.some((w) => /Arcana is already granted by Sage/.test(w.text) && w.spec === id)).toBe(true);
    expect(s.analysis.specs.find((x) => x.id === id)!.options.filter((o) => o.problem).map((o) => o.value)).toEqual(['arcana']);
  });

  it('offers the skills and tools of the books that are turned on, each once', async () => {
    const data = await realData();
    const listed = (sources: string[]) => {
      const settings = { ...defaultSettings('2024'), sources };
      const c = newCharacter(settings);
      c.background = 'Charlatan|XPHB';
      return derive(c, makeView(data, settings)).analysis.specs.find((s) => s.profCat === 'mixed')!.options;
    };
    const own = listed(['XPHB']).map((o) => o.label);
    expect(own.length).toBe(18 + 37);
    expect(own).toEqual(expect.arrayContaining(['Stealth', "Smith's Tools", 'Playing Cards', 'Lute']));
    expect(own.filter((l) => /\(|Zulkoon|Playing Card Set/.test(l))).toEqual([]);
    const both = listed(['XPHB', 'PHB', 'SCAG']).map((o) => o.label);
    expect(both).toContain('Zulkoon');
    expect(both).not.toContain('Playing Card Set');
    expect(new Set(both).size).toBe(both.length);
    expect(listed(['XPHB']).find((o) => o.label === 'Forgery Kit')?.detail).toBe('already proficient · Charlatan');
  });

  it('Expertise only on proficient skills, once each', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Rogue|XPHB' }];
    c.levels = Array.from({ length: 6 }, () => ({ cls: 'Rogue|XPHB' }));
    c.choices['cls:Rogue|XPHB:start:skills:skill:0'] = ['stealth', 'acrobatics', 'insight', 'perception'];
    const specs = () => derive(c, view).analysis.specs.filter((x) => /Expertise:fd:expertise/.test(x.id));
    const [l1, l6] = specs();
    expect(l1.options.find((o) => o.value === 'arcana')?.detail).toBe('not proficient');
    expect(l1.options.find((o) => o.value === 'stealth')?.disabled).toBeFalsy();
    // Only proficient skills are listed.
    const skilled = derive(c, view).analysis.grants.skills;
    expect(l1.options.filter((o) => !o.hidden && !skilled.has(o.value)).map((o) => o.value).filter((v) => !/tools/i.test(v))).toEqual([]);
    expect(l1.options.some((o) => o.hidden)).toBe(true);
    c.choices[l1.id] = ['stealth', 'acrobatics'];
    const l6b = specs().find((x) => x.id === l6.id)!;
    expect(l6b.options.find((o) => o.value === 'stealth')?.disabled).toBe(true);
    expect(l6b.options.find((o) => o.value === 'stealth')?.detail).toContain('already has Expertise');
  });

  it('Scholar only takes a skill you are proficient in', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Wizard|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }, { cls: 'Wizard|XPHB' }];
    const skills = 'cls:Wizard|XPHB:start:skills:skill:0';
    c.choices[skills] = ['arcana', 'investigation'];
    const scholar = (ch = c) => derive(ch, view).analysis.specs.find((x) => /Scholar/.test(x.id))!;
    const id = scholar().id;
    expect(scholar().options.filter((o) => !o.disabled).map((o) => o.value)).toEqual(['arcana', 'investigation']);

    // A pick that lost its proficiency is flagged and has no effect.
    c.choices[id] = ['religion'];
    const bad = derive(c, view);
    expect(scholar().options.find((o) => o.value === 'religion')?.problem).toContain('not proficient');
    expect(bad.warnings.some((w) => w.spec === id)).toBe(true);
    expect(bad.applied.some((x) => /Religion/.test(x.text))).toBe(false);
    expect(bad.skills.find((x) => x.name === 'religion')?.expertise).toBe(false);

    c.choices[id] = ['arcana'];
    const good = derive(c, view);
    expect(good.warnings.some((w) => w.spec === id)).toBe(false);
    expect(good.applied.some((x) => x.text === 'Expertise: Arcana')).toBe(true);
    expect(good.skills.find((x) => x.name === 'arcana')?.expertise).toBe(true);

    // Older saves stored the position in the list.
    const old = JSON.parse(JSON.stringify(c));
    delete old.choices[id];
    old.choices[id.replace(/:expertise:0$/, ':alt')] = ['2'];
    expect(parseCharacter(old).choices[id]).toEqual(['investigation']);
  });

  /** A level 4 character of one class with a feat (2024 rules). */
  const withFeat = async (cls: string, feat: string, level = 4) => {
    const settings = defaultSettings('2024');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: cls }];
    c.levels = Array.from({ length: level }, () => ({ cls }));
    const slot = `cls:${cls}:L4:Ability Score Improvement:feat`;
    c.choices[slot] = [feat];
    const run = () => derive(c, view);
    return { c, run, mine: () => run().analysis.specs.filter((x) => x.id.startsWith(`${slot}>`)) };
  };

  it('Resilient: one pick, only from saves you lack', async () => {
    const { c, run, mine } = await withFeat('Wizard|XPHB', 'Resilient|XPHB');
    expect(mine().length).toBe(1);
    expect(mine()[0].options.filter((o) => o.disabled).map((o) => o.value)).toEqual(['int', 'wis']);
    c.choices[mine()[0].id] = ['con'];
    expect(run().analysis.grants.saves.has('con')).toBe(true);
    expect(run().warnings.some((w) => /Resilient/.test(w.text))).toBe(false);
    c.choices[mine()[0].id] = ['int'];
    expect(run().warnings.some((w) => /Intelligence is already granted by Wizard/.test(w.text))).toBe(true);
  });

  it.each([
    ['Ranger|XPHB', 'Gloom Stalker|XPHB', 'Iron Mind'],
    ['Fighter|XPHB', 'Samurai|XGE', 'Elegant Courtier'],
  ])('%s %s: Wisdom saves are automatic, a choice only if you already have them', async (cls, subclass, feature) => {
    const base = defaultSettings('2024');
    const settings = { ...base, sources: [...base.sources, 'XGE'] };
    const view = makeView(await realData(), settings);
    const build = (levels: string[]) => {
      const c = newCharacter(settings);
      c.classes = [...new Set(levels)].map((ref) => (ref === cls ? { ref, subclass } : { ref }));
      c.levels = levels.map((l) => ({ cls: l }));
      return c;
    };
    const seven = Array.from({ length: 7 }, () => cls);
    const specs = (c: ReturnType<typeof build>) => derive(c, view).analysis.specs.filter((x) => x.id.includes(`${feature}:fd:saves`));

    const plain = build(seven);
    expect(derive(plain, view).saves.wis.prof).toBe(true);
    expect(specs(plain)).toEqual([]);
    expect(derive(plain, view).applied.some((x) => x.text === 'Saving throws: WIS')).toBe(true);

    // A Druid has Intelligence and Wisdom, so only Charisma is left.
    const druid = build(['Druid|XPHB', ...seven]);
    const [spec] = specs(druid);
    expect(spec.options.filter((o) => !o.disabled).map((o) => o.value)).toEqual(['cha']);
    druid.choices[spec.id] = ['cha'];
    expect(derive(druid, view).saves.cha.prof).toBe(true);

    // Resilient (Wisdom) from a class listed after this one counts too.
    const later = build([...seven, ...Array.from({ length: 4 }, () => 'Barbarian|XPHB')]);
    const asi = derive(later, view).analysis.specs.find((x) => x.kind === 'feat' && x.id.startsWith('cls:Barbarian|XPHB:L4'))!;
    later.choices[asi.id] = ['Resilient|XPHB'];
    const abil = derive(later, view).analysis.specs.find((x) => x.id.startsWith(`${asi.id}>Resilient`))!;
    expect(abil.options.find((o) => o.value === 'wis')?.disabled).toBe(true);
    later.choices[abil.id] = ['wis'];
    expect(specs(later)[0].options.map((o) => o.value)).toEqual(['int', 'cha']);
  });

  it('names a feat category once, without its class code', async () => {
    const settings = defaultSettings('2024');
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Paladin|XPHB' }];
    c.levels = [{ cls: 'Paladin|XPHB' }, { cls: 'Paladin|XPHB' }];
    const spec = derive(c, makeView(await realData(), settings)).analysis.specs.find((x) => x.id.endsWith(':fp:Fighting Style'))!;
    expect(spec.label).toBe('Choose a feat (Fighting Style)');
  });

  it('Resilient: a save the class gives later is not flagged', async () => {
    const { c, run, mine } = await withFeat('Rogue|XPHB', 'Resilient|XPHB', 15); // Slippery Mind: Wis and Cha at 15
    c.choices[mine()[0].id] = ['wis'];
    expect(run().warnings.some((w) => /Resilient/.test(w.text))).toBe(false);
  });

  it('Keen Mind gives Expertise in a skill you already have, otherwise proficiency', async () => {
    const { c, run, mine } = await withFeat('Wizard|XPHB', 'Keen Mind|XPHB');
    c.choices['cls:Wizard|XPHB:start:skills:skill:0'] = ['arcana', 'investigation'];
    const spec = mine().find((x) => x.profCat === 'skill')!;
    expect(spec.options.some((o) => o.disabled)).toBe(false);
    const skill = (n: string) => run().skills.find((x) => x.name === n)!;
    c.choices[spec.id] = ['arcana'];
    expect(skill('arcana').expertise).toBe(true);
    expect(run().warnings.some((w) => /Arcana/.test(w.text))).toBe(false);
    c.choices[spec.id] = ['history'];
    expect(skill('history')).toMatchObject({ prof: true, expertise: false });
    // Scholar already gave Expertise in Arcana: Keen Mind can't add it again.
    c.choices['cls:Wizard|XPHB:L2:Scholar:fd:expertise:expertise:0'] = ['arcana'];
    expect(mine().find((x) => x.id === spec.id)!.options.find((o) => o.value === 'arcana')?.disabled).toBe(true);
  });

  it('Knowledge Domain (2014) doubles the bonus for its skills', async () => {
    const settings = defaultSettings('2014');
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Cleric|PHB', subclass: 'Knowledge Domain|PHB' }];
    c.levels = [{ cls: 'Cleric|PHB' }];
    c.choices['cls:Cleric|PHB:L1:Blessings of Knowledge:fd:skills:skill:0'] = ['arcana', 'history'];
    const s = derive(c, view);
    expect(s.skills.filter((x) => x.expertise).map((x) => x.name).sort()).toEqual(['arcana', 'history']);
  });

  it('Knowledge Domain (Heroes of Faerûn): two skills with Expertise, a tool, Intelligence saves at 6', async () => {
    const settings = { ...defaultSettings('2024'), sources: ['XPHB', 'XDMG', 'FRHoF'] };
    const view = makeView(await realData(), settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Cleric|XPHB', subclass: 'Knowledge Domain|FRHoF' }];
    c.levels = Array.from({ length: 3 }, () => ({ cls: 'Cleric|XPHB' }));
    const base = 'cls:Cleric|XPHB:L3:Blessings of Knowledge:fd';
    const specs = derive(c, view).analysis.specs.filter((x) => x.id.startsWith(base));
    expect(specs.map((x) => [x.id.slice(base.length + 1), x.count, x.options.length])).toEqual([
      ['skills:skill:0', 2, 4],
      ['tools:tool:0', 1, 17],
    ]);
    c.choices[`${base}:skills:skill:0`] = ['arcana', 'nature'];
    c.choices[`${base}:tools:tool:0`] = [specs[1].options[0].value];
    const s = derive(c, view);
    expect(s.skills.filter((x) => x.expertise).map((x) => x.name).sort()).toEqual(['arcana', 'nature']);
    expect(s.warnings.some((w) => /Blessings of Knowledge/.test(w.text))).toBe(false);
    expect(s.analysis.grants.saves.has('int')).toBe(false);
    c.levels = Array.from({ length: 6 }, () => ({ cls: 'Cleric|XPHB' }));
    expect(derive(c, view).analysis.grants.saves.has('int')).toBe(true);
  });

  it('no class or subclass offers Expertise in a skill you lack', async () => {
    const data = await realData();
    for (const ed of ['2014', '2024'] as const) {
      const settings = defaultSettings(ed);
      const view = makeView(data, settings);
      for (const cls of view.classes)
        for (const sub of [undefined, ...view.subclassesOf(cls)]) {
          const c = newCharacter(settings);
          const ref = `${cls.name}|${cls.source}`;
          c.classes = [{ ref, subclass: sub && `${sub.name}|${sub.source}` }];
          c.levels = Array.from({ length: 20 }, () => ({ cls: ref }));
          const s = derive(c, view);
          for (const x of s.analysis.specs) {
            if (!/expertise/i.test(x.id + x.label) || x.kind === 'alt') continue;
            const wrong = x.options.filter((o) => !o.disabled && !s.analysis.grants.skills.has(o.value)).map((o) => o.label);
            expect(wrong, `${ref} ${sub?.name ?? ''} ${x.label}`).toEqual([]);
          }
        }
    }
  });

  it('offers an optional replacement when two fixed grants overlap', async () => {
    const data = await realData();
    const settings = defaultSettings('2014');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.species = 'Half-Orc|PHB';
    c.background = 'Soldier|PHB';
    c.classes = [{ ref: 'Fighter|PHB' }];
    c.levels = [{ cls: 'Fighter|PHB' }];
    const s0 = derive(c, view);
    const dup = s0.analysis.specs.find((x) => x.id === 'dup:skill:intimidation');
    expect(dup?.optional).toBe(true);
    expect(s0.warnings.some((w) => /Intimidation comes from both/.test(w.text))).toBe(false);
    c.choices['dup:skill:intimidation'] = ['stealth'];
    expect(derive(c, view).skills.find((x) => x.name === 'stealth')?.prof).toBe(true);
  });

  it('known casters are not marked as preparing spells', async () => {
    const data = await realData();
    const settings = defaultSettings('2014');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.classes = [{ ref: 'Sorcerer|PHB' }];
    c.levels = [{ cls: 'Sorcerer|PHB' }];
    c.choices['spells:Sorcerer|PHB:known'] = ['Magic Missile|PHB', 'Shield|PHB'];
    const sc = derive(c, view).spellcasting[0];
    expect(sc.spells.length).toBe(2);
    expect(sc.prepared.size).toBe(0);
  });
});

describe.runIf(process.env.INTEGRATION)('lineage-linked resistances', () => {
  it('Tiefling/Dragonborn: no separate resistance choice; the lineage sets it', async () => {
    const { variantOptions } = await import('../rules/analyze');
    const data = await realData();
    const settings = defaultSettings('2024');
    const view = makeView(data, settings);
    const c = newCharacter(settings);
    c.species = 'Tiefling|XPHB';
    expect(derive(c, view).analysis.specs.some((x) => x.id.startsWith('species:resist'))).toBe(false);
    c.speciesVariant = 'Tiefling; Infernal Legacy';
    const s = derive(c, view);
    expect(s.analysis.specs.some((x) => x.id.startsWith('species:resist'))).toBe(false);
    expect(s.defenses.resist).toContain('Fire');
    const labels = variantOptions(view.findRace('Dragonborn|XPHB')!).map((v) => v.label);
    expect(labels).toContain('Black');
    expect(labels.some((l) => l.startsWith('('))).toBe(false);
  });
});
