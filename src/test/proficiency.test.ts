import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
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
    expect(s.warnings.some((w) => /Arcana is already granted by Sage/.test(w.text))).toBe(true);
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
    c.choices[l1.id] = ['stealth', 'acrobatics'];
    const l6b = specs().find((x) => x.id === l6.id)!;
    expect(l6b.options.find((o) => o.value === 'stealth')?.disabled).toBe(true);
    expect(l6b.options.find((o) => o.value === 'stealth')?.detail).toContain('already has Expertise');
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
