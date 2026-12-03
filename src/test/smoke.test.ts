import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { realData } from './realData';

describe.runIf(process.env.INTEGRATION)('real data smoke', () => {
  it('2014 hill dwarf cleric', async () => {
    const data = await realData();
    const settings = defaultSettings('2014');
    const c = newCharacter(settings);
    c.species = 'Dwarf|PHB';
    c.speciesVariant = 'Hill|PHB';
    c.background = 'Acolyte|PHB';
    c.classes = [{ ref: 'Cleric|PHB', subclass: 'Life Domain|PHB' }];
    c.levels = [{ cls: 'Cleric|PHB' }];
    c.abilities.base = { str: 14, dex: 10, con: 14, int: 8, wis: 15, cha: 12 };
    const s = derive(c, makeView(data, settings));
    console.log(JSON.stringify({ line: s.classLine, sp: s.speciesLine, hp: s.hpMax, ac: s.ac, abil: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.score])), saves: Object.entries(s.saves).filter(([, v]) => v.prof).map(([k]) => k), specs: s.analysis.specs.map((x) => `${x.id} [${x.count}] ${x.options.length}`), warnings: s.warnings.map((w) => w.text), features: s.features.map((f) => f.name), always: s.alwaysSpells.map((x) => x.spell.name), slots: s.slots }, null, 1));
    expect(s.abilities.con.score).toBe(16);
    expect(s.abilities.wis.score).toBe(16);
    expect(s.hpMax).toBe(8 + 3 + 1);
    expect(s.saves.wis.prof).toBe(true);
    expect(s.slots[0]).toBe(2);
  });

  it('2024 high elf wizard 3 / fighter 2', async () => {
    const data = await realData();
    const settings = defaultSettings('2024');
    const c = newCharacter(settings);
    c.species = 'Elf|XPHB';
    c.speciesVariant = 'Elf; High Elf Lineage';
    c.background = 'Sage|XPHB';
    c.classes = [{ ref: 'Wizard|XPHB', subclass: 'Evoker|XPHB' }, { ref: 'Fighter|XPHB' }];
    c.levels = ['Wizard|XPHB', 'Wizard|XPHB', 'Fighter|XPHB', 'Wizard|XPHB', 'Fighter|XPHB'].map((cls) => ({ cls }));
    c.abilities.base = { str: 13, dex: 14, con: 13, int: 15, wis: 12, cha: 8 };
    c.choices['bg:ability:alt'] = ['0'];
    c.choices['bg:ability:pick'] = ['int', 'con'];
    const s = derive(c, makeView(data, settings));
    console.log(JSON.stringify({ line: s.classLine, sp: s.speciesLine, hp: s.hpMax, ac: s.ac, abil: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.score])), specs: s.analysis.specs.map((x) => `${x.id} [${x.count}] ${x.options.length}`), warnings: s.warnings.map((w) => w.text), features: s.features.map((f) => `${f.source}: ${f.name}`), always: s.alwaysSpells.map((x) => x.spell.name), slots: s.slots, items: s.inventory.map((i) => i.name) }, null, 1));
    expect(s.abilities.int.score).toBe(17);
    expect(s.slots.slice(0, 2)).toEqual([4, 2]);
    expect(s.classLine).toContain('Wizard 3');
  });
});
