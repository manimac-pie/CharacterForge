import { describe, expect, it } from 'vitest';
import { makeView } from '../data/view';
import { type Character, newCharacter } from '../model/character';
import { type Edition, defaultSettings } from '../model/settings';
import { derive } from '../rules/derive';
import { type FormulaEnv, evalFormula, isPassive } from '../rules/foundry';
import { realData } from './realData';

const env: FormulaEnv = {
  totalLevel: 7,
  classLevels: { sorcerer: 3, fighter: 4 },
  mods: { wis: 2 },
  prof: 3,
  walk: 30,
  scale: (c, id) => (c === 'monk' && id === 'unarmored-movement' ? 15 : undefined),
};

describe('foundry formulas', () => {
  it('evaluates the formula forms used in 5etools data', () => {
    expect(evalFormula('@classes.sorcerer.levels', env)).toBe(3);
    expect(evalFormula('(2 * @details.level)', env)).toBe(14);
    expect(evalFormula('@abilities.wis.mod', env)).toBe(2);
    expect(evalFormula('(sign(@attributes.movement.walk) * @scale.monk.unarmored-movement)', env)).toBe(15);
    expect(evalFormula('10', env)).toBe(10);
    expect(evalFormula(5, env)).toBe(5);
    expect(evalFormula('@scale.unknown.thing', env)).toBeUndefined();
    expect(evalFormula('alert("x")', env)).toBeUndefined();
  });
  it('only applies always-on effects', () => {
    expect(isPassive({ transfer: true, changes: [] })).toBe(true);
    expect(isPassive({ transfer: true, disabled: true, changes: [] })).toBe(false);
    expect(isPassive({ duration: { turns: 1 }, changes: [] })).toBe(false);
    expect(isPassive({ changes: [] })).toBe(false);
  });
});

describe.runIf(process.env.INTEGRATION)('foundry data on real characters', () => {
  async function build(edition: Edition, f: (c: Character) => void) {
    const data = await realData();
    const settings = { ...defaultSettings(edition), sources: ['PHB', 'XPHB', 'XGE', 'TCE'] };
    const c = newCharacter(settings);
    f(c);
    return derive(c, makeView(data, settings));
  }
  const lv = (ref: string, n: number) => Array.from({ length: n }, () => ({ cls: ref }));

  it('Life Domain gets heavy armor; Hill Dwarf toughness still applies', async () => {
    const s = await build('2014', (c) => {
      c.species = 'Dwarf|PHB';
      c.speciesVariant = 'Hill|PHB';
      c.classes = [{ ref: 'Cleric|PHB', subclass: 'Life Domain|PHB' }];
      c.levels = lv('Cleric|PHB', 1);
      c.abilities.base = { str: 14, dex: 10, con: 14, int: 8, wis: 15, cha: 12 };
    });
    expect(s.profs.armor).toContain('Heavy armor');
    expect(s.hpMax).toBe(12);
    expect(s.defenses.resist).toContain('Poison');
  });

  it('Barbarian Fast Movement and Primal Champion', async () => {
    const s5 = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Barbarian|XPHB' }];
      c.levels = lv('Barbarian|XPHB', 5);
      c.abilities.base = { str: 15, dex: 14, con: 15, int: 8, wis: 10, cha: 8 };
    });
    expect(s5.speed).toBe('40 ft');
    // Only the 2014 Primal Champion has Foundry effects (the 2024 one is a known gap for the override table).
    const s20 = await build('2014', (c) => {
      c.species = 'Human|PHB';
      c.speciesVariant = '|PHB';
      c.classes = [{ ref: 'Barbarian|PHB' }];
      c.levels = lv('Barbarian|PHB', 20);
      c.abilities.base = { str: 20, dex: 14, con: 18, int: 8, wis: 10, cha: 8 };
    });
    expect(s20.abilities.str.score).toBe(24);
    expect(s20.abilities.con.score).toBe(23); // 18 + 1 (Human) + 4
  });

  it('Monk Unarmored Movement uses the class table', async () => {
    const s = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Monk|XPHB' }];
      c.levels = lv('Monk|XPHB', 6);
    });
    expect(s.speed).toBe('45 ft');
  });

  it('Draconic Sorcery: AC 10 + DEX + CHA and +1 HP per level', async () => {
    const s = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Sorcerer|XPHB', subclass: 'Draconic Sorcery|XPHB' }];
      c.levels = lv('Sorcerer|XPHB', 3);
      c.abilities.base = { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 };
    });
    expect(s.ac).toBe(10 + 2 + 3);
    expect(s.hpMax).toBe(6 + 4 + 4 + 2 * 3 + 3);
  });

  it('Rogue Expertise comes from the data', async () => {
    const s = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Rogue|XPHB' }];
      c.levels = lv('Rogue|XPHB', 1);
    });
    expect(s.analysis.specs.some((x) => /Expertise/.test(x.label) && x.id.startsWith('cls:Rogue|XPHB:L1:Expertise'))).toBe(true);
    expect(s.applied.some((x) => x.text.startsWith('Languages: Thieves'))).toBe(true);
  });

  it('Tough feat: +2 HP per level', async () => {
    const s = await build('2014', (c) => {
      c.species = 'Human|PHB';
      c.speciesVariant = 'Variant|PHB';
      c.choices['species:feats:feat:0'] = ['Tough|PHB'];
      c.classes = [{ ref: 'Fighter|PHB' }];
      c.levels = lv('Fighter|PHB', 2);
      c.abilities.base = { str: 15, dex: 10, con: 14, int: 8, wis: 10, cha: 8 };
    });
    expect(s.hpMax).toBe(10 + 6 + 2 * 2 + 4);
  });
});

describe.runIf(process.env.INTEGRATION)('hand-written overrides (layer 2)', () => {
  async function build(edition: Edition, f: (c: Character) => void) {
    const data = await realData();
    const settings = { ...defaultSettings(edition), sources: ['PHB', 'XPHB', 'XGE', 'TCE'] };
    const c = newCharacter(settings);
    c.abilities.base = { str: 15, dex: 14, con: 16, int: 8, wis: 14, cha: 10 };
    f(c);
    return derive(c, makeView(data, settings));
  }
  const lv = (ref: string, n: number) => Array.from({ length: n }, () => ({ cls: ref }));

  it('Barbarian and Monk Unarmored Defense', async () => {
    const barb = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Barbarian|XPHB' }];
      c.levels = lv('Barbarian|XPHB', 1);
    });
    expect(barb.ac).toBe(10 + 2 + 3);
    expect(barb.acNote).toBe('Unarmored Defense');
    const monk = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Monk|XPHB' }];
      c.levels = lv('Monk|XPHB', 1);
    });
    expect(monk.ac).toBe(10 + 2 + 2);
  });

  it('Defense fighting style only adds AC in armor', async () => {
    const setup = (armor: boolean) => (c: Character) => {
      c.species = 'Dwarf|PHB';
      c.speciesVariant = 'Hill|PHB';
      c.classes = [{ ref: 'Fighter|PHB' }];
      c.levels = lv('Fighter|PHB', 1);
      c.choices['cls:Fighter|PHB:of:Fighting Style'] = ['Defense|PHB'];
      c.settings.startingGear = 'gold';
      if (armor) c.equipment.extra = [{ name: 'Chain Mail', ref: 'Chain Mail|PHB', qty: 1 }];
    };
    expect((await build('2014', setup(true))).ac).toBe(17);
    expect((await build('2014', setup(false))).ac).toBe(12);
  });

  it('Twilight Eyes of Night and Gloom Stalker Umbral Sight', async () => {
    const tw = await build('2014', (c) => {
      c.species = 'Human|PHB';
      c.speciesVariant = '|PHB';
      c.classes = [{ ref: 'Cleric|PHB', subclass: 'Twilight Domain|TCE' }];
      c.levels = lv('Cleric|PHB', 1);
    });
    expect(tw.darkvision).toBe(300);
    const gs = await build('2024', (c) => {
      c.species = 'Elf|XPHB';
      c.speciesVariant = 'Elf; Wood Elf Lineage';
      c.classes = [{ ref: 'Ranger|XPHB', subclass: 'Gloom Stalker|XPHB' }];
      c.levels = lv('Ranger|XPHB', 3);
    });
    expect(gs.darkvision).toBe(120);
  });

  it('2024 Primal Champion and Monk proficiency in all saves', async () => {
    const barb = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Barbarian|XPHB' }];
      c.levels = lv('Barbarian|XPHB', 20);
      c.abilities.base = { str: 20, dex: 14, con: 20, int: 8, wis: 10, cha: 8 };
    });
    expect(barb.abilities.str.score).toBe(24);
    const monk = await build('2024', (c) => {
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Monk|XPHB' }];
      c.levels = lv('Monk|XPHB', 14);
    });
    expect(Object.values(monk.saves).every((x) => x.prof)).toBe(true);
  });

  it('feat resistances from regular feat data', async () => {
    const s = await build('2014', (c) => {
      c.species = 'Human|PHB';
      c.speciesVariant = 'Variant|PHB';
      c.choices['species:feats:feat:0'] = ['Infernal Constitution|XGE'];
      c.classes = [{ ref: 'Fighter|PHB' }];
      c.levels = lv('Fighter|PHB', 1);
    });
    expect(s.defenses.resist).toEqual(expect.arrayContaining(['Cold', 'Poison']));
  });
});

describe.runIf(process.env.INTEGRATION)('override choices', () => {
  it('Aspect of the Wilds: Owl gives darkvision, Panther a climb speed', async () => {
    const data = await realData();
    const settings = { ...defaultSettings('2024'), sources: ['XPHB'] };
    const mk = (opt: string) => {
      const c = newCharacter(settings);
      c.species = 'Human|XPHB';
      c.classes = [{ ref: 'Barbarian|XPHB', subclass: 'Path of the Wild Heart|XPHB' }];
      c.levels = Array.from({ length: 6 }, () => ({ cls: 'Barbarian|XPHB' }));
      const s0 = derive(c, makeView(data, settings));
      const spec = s0.analysis.specs.find((x) => x.label === 'Choose an Aspect of the Wilds option');
      expect(spec).toBeDefined();
      c.choices[spec!.id] = [opt];
      return derive(c, makeView(data, settings));
    };
    expect(mk('Owl').darkvision).toBe(60);
    expect(mk('Panther').speed).toBe('40 ft, climb 40 ft');
  });
});
