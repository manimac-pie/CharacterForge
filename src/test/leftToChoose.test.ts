import { describe, expect, it } from 'vitest';
import type { Character } from '../model/character';
import type { Sheet } from '../rules/derive';
import type { ChoiceSpec } from '../rules/types';
import { leftToChoose, onStep, picksLeft } from '../ui/choiceProgress';

const options = (...values: string[]) => values.map((value) => ({ value, label: value }));
const plans = { id: 'plans', step: 'class', section: 'Artificer', label: 'Choose 4 plans', count: 4, options: options('a', 'b', 'c', 'd', 'e') } as ChoiceSpec;
const increase = { id: 'bg:ability:alt', step: 'background', section: 'Sage', label: 'Increase', kind: 'ability', count: 2, weights: [2, 1], options: options('con', 'int', 'wis') } as unknown as ChoiceSpec;
const sheet = {
  analysis: { specs: [plans, increase] },
  warnings: [
    { step: 'class', text: 'Choose 4 plans', spec: 'plans' },
    { step: 'background', text: 'Increase', spec: 'bg:ability:alt' },
    { step: 'species', text: 'Choose an Elf lineage', spec: 'species:lineage' },
  ],
} as unknown as Sheet;
const char = (choices: Record<string, string[]>) => ({ choices }) as unknown as Character;

describe('what is left to choose', () => {
  it('counts picks, not choices', () => {
    expect(picksLeft(plans, {})).toBe(4);
    expect(picksLeft(plans, { plans: ['a', 'b'] })).toBe(2);
    expect(picksLeft(plans, { plans: ['a', 'b', 'c', 'd'] })).toBe(0);
  });

  it('adds up to the same number for the pages and the whole character', () => {
    const c = char({ plans: ['a'] });
    expect(leftToChoose(sheet, c, 'class')).toBe(3);
    expect(leftToChoose(sheet, c, 'background')).toBe(2);
    expect(leftToChoose(sheet, c, 'species')).toBe(1);
    expect(leftToChoose(sheet, c)).toBe(6);
  });

  it('counts an ability score increase on the Abilities page too, where it can also be picked', () => {
    expect(leftToChoose(sheet, char({}), 'abilities')).toBe(2);
    expect(onStep(sheet.warnings[0], 'abilities', sheet)).toBe(false);
  });
});
