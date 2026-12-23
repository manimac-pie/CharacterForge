import type { Ability } from '../data/util';
import { multiclassProblem, variantOptions } from '../rules/analyze';
import { describe, expect, it } from 'vitest';
import { newCharacter } from '../model/character';
import { addClass, autoOrder, classLevel, levelIndexInfo, moveLevel, setClassLevel, setTotalLevel } from '../model/levels';
import { type CasterInfo, computeSlots, evalPreparedFormula, maxSpellLevel } from '../rules/spellcasting';
import { importJsonText, characterToJson } from '../io/json';

const caster = (progression: CasterInfo['progression'], modern = false): CasterInfo => ({ progression, modern, entity: {} });

describe('spell slots', () => {
  it('single-class full caster uses its own table', () => {
    expect(computeSlots([{ info: caster('full'), level: 5 }]).slots.slice(0, 3)).toEqual([4, 3, 2]);
  });
  it('2014 paladin gets no slots at level 1, 2024 paladin does', () => {
    expect(computeSlots([{ info: caster('1/2'), level: 1 }]).slots[0]).toBe(0);
    expect(computeSlots([{ info: caster('1/2', true), level: 1 }]).slots[0]).toBe(2);
  });
  it('single-class paladin 5 has 2nd-level spells', () => {
    expect(computeSlots([{ info: caster('1/2'), level: 5 }]).slots.slice(0, 2)).toEqual([4, 2]);
    expect(maxSpellLevel(caster('1/2'), 5)).toBe(2);
  });
  it('multiclass Paladin 5 / Sorcerer 3 (2014) = caster level 5', () => {
    const r = computeSlots([
      { info: caster('1/2'), level: 5 },
      { info: caster('full'), level: 3 },
    ]);
    expect(r.slots.slice(0, 3)).toEqual([4, 3, 2]);
  });
  it('Eldritch Knight third caster', () => {
    expect(computeSlots([{ info: caster('1/3'), level: 3 }]).slots[0]).toBe(2);
    expect(computeSlots([{ info: caster('1/3'), level: 7 }]).slots.slice(0, 2)).toEqual([4, 2]);
  });
  it('pact magic stays separate', () => {
    const r = computeSlots([
      { info: caster('pact'), level: 5 },
      { info: caster('full'), level: 2 },
    ]);
    expect(r.pact).toEqual({ count: 2, level: 3 });
    expect(r.slots.slice(0, 2)).toEqual([3, 0]);
  });
});

describe('prepared formula', () => {
  it('evaluates 5etools formulas with floor division', () => {
    expect(evalPreparedFormula('<$level$> + <$wis_mod$>', 3, { wis: 3 })).toBe(6);
    expect(evalPreparedFormula('<$level$> / 2 + <$cha_mod$>', 5, { cha: 2 })).toBe(4);
    expect(evalPreparedFormula('<$level$> + <$int_mod$>', 1, { int: -3 })).toBe(1);
  });
});

describe('level timeline', () => {
  it('adds, levels, reorders and groups classes', () => {
    let c = addClass(newCharacter(), 'Wizard|XPHB');
    c = setClassLevel(c, 'Wizard|XPHB', 3);
    c = addClass(c, 'Fighter|XPHB');
    expect(c.levels.map((l) => l.cls)).toEqual(['Wizard|XPHB', 'Wizard|XPHB', 'Wizard|XPHB', 'Fighter|XPHB']);
    c = moveLevel(c, 3, 1);
    expect(levelIndexInfo(c).map((x) => `${x.cls.split('|')[0]}${x.clsLevel}`)).toEqual(['Wizard1', 'Fighter1', 'Wizard2', 'Wizard3']);
    c = autoOrder(c);
    expect(c.levels.map((l) => l.cls)[1]).toBe('Wizard|XPHB');
    c = setTotalLevel(c, 2);
    expect(c.levels.length).toBe(2);
    expect(classLevel(c, 'Wizard|XPHB')).toBe(2);
  });
});

describe('json', () => {
  it('round-trips and rejects foreign files', () => {
    const c = addClass(newCharacter(), 'Wizard|XPHB');
    c.choices['x'] = ['a'];
    expect(importJsonText(characterToJson(c))).toEqual(c);
    expect(() => importJsonText('{"hello":1}')).toThrow(/not made by Character Forge/);
    expect(() => importJsonText('nope')).toThrow(/not valid JSON/);
  });
});

describe('replaceClass', () => {
  it('swaps a class in place and clears its choices', async () => {
    const { replaceClass } = await import('../model/levels');
    const c = newCharacter();
    c.classes = [{ ref: 'Wizard|XPHB', subclass: 'Evoker|XPHB' }, { ref: 'Fighter|XPHB' }];
    c.levels = [{ cls: 'Wizard|XPHB' }, { cls: 'Fighter|XPHB' }, { cls: 'Wizard|XPHB', hp: 4 }];
    c.choices = { 'cls:Wizard|XPHB:start:skills': ['arcana'], 'spells:Wizard|XPHB:book': ['x'], 'cls:Fighter|XPHB:L1:Weapon Mastery:masteries': ['y'], 'species:size': ['M'] };
    const r = replaceClass(c, 'Wizard|XPHB', 'Cleric|XPHB');
    expect(r.classes).toEqual([{ ref: 'Cleric|XPHB' }, { ref: 'Fighter|XPHB' }]);
    expect(r.levels.map((l) => l.cls)).toEqual(['Cleric|XPHB', 'Fighter|XPHB', 'Cleric|XPHB']);
    expect(r.levels[2].hp).toBeUndefined();
    expect(Object.keys(r.choices).sort()).toEqual(['cls:Fighter|XPHB:L1:Weapon Mastery:masteries', 'species:size']);
    expect(replaceClass(c, 'Wizard|XPHB', 'Fighter|XPHB')).toBe(c);
  });
});

describe('multiclass requirements', () => {
  const scores = (o: Partial<Record<Ability, number>>) => ({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8, ...o });
  it('2014 Fighter needs STR or DEX; Monk needs both DEX and WIS', () => {
    const fighter = { multiclassing: { requirements: { or: [{ str: 13, dex: 13 }] } } };
    expect(multiclassProblem(fighter, scores({ dex: 13 }))).toBeNull();
    expect(multiclassProblem(fighter, scores({}))).toBe('STR 13 or DEX 13');
    const monk = { multiclassing: { requirements: { dex: 13, wis: 13 } } };
    expect(multiclassProblem(monk, scores({ dex: 13 }))).toBe('WIS 13');
    expect(multiclassProblem(monk, scores({ dex: 13, wis: 13 }))).toBeNull();
  });
  it('2024 classes need 13 in their primary ability', () => {
    expect(multiclassProblem({ primaryAbility: [{ str: true }, { dex: true }] }, scores({ dex: 13 }))).toBeNull();
    expect(multiclassProblem({ primaryAbility: [{ dex: true, wis: true }] }, scores({ dex: 13 }))).toBe('DEX 13 & WIS 13');
  });
});

describe('species names with regex characters', () => {
  it('names its versions without breaking on brackets', () => {
    const race = { name: 'Elf (Feywild', source: 'Brew', versions: [{ name: 'Elf (Feywild; Sea' }, { name: 'Elf (Feywild, Sky' }] };
    expect(variantOptions(race).map((o) => o.label)).toEqual(['Sea', 'Sky']);
  });
});

describe('importing hand-edited files', () => {
  const file = (extra: object) => JSON.stringify({ app: 'dnd-character-creator', schemaVersion: 1, ...extra });
  it('reads numbers written as text as numbers', () => {
    const c = importJsonText(file({ abilities: { base: { str: '15', dex: 'lots' } }, equipment: { coins: { gp: '10' } } }));
    expect(c.abilities.base.str).toBe(15);
    expect(c.abilities.base.dex).toBe(8);
    expect(c.equipment.coins.gp).toBe(10);
  });
  it('falls back to defaults for settings of the wrong type', () => {
    const c = importJsonText(file({ settings: { edition: '5e', sources: 'XPHB', feats: 'yes', homebrew: [1, 'a.json'] } }));
    expect(c.settings.edition).toBe('2024');
    expect(c.settings.sources).toEqual(['XPHB', 'XDMG']);
    expect(c.settings.feats).toBe(true);
    expect(c.settings.homebrew).toEqual(['a.json']);
  });
  it('keeps only text details and an image portrait', () => {
    const c = importJsonText(file({ details: { name: 42, eyes: 'grey', portrait: 'https://example.com/x.jpg' } }));
    expect(c.details.name).toBe('');
    expect(c.details.eyes).toBe('grey');
    expect(c.details.portrait).toBeUndefined();
  });
});
