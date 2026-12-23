import { describe, expect, it } from 'vitest';
import type { ChoiceSpec } from '../rules/types';
import { assignAbility, increaseState } from '../ui/choiceProgress';

describe('ability score increase', () => {
  it('picking an ability another amount has swaps the two', () => {
    expect(assignAbility([''], 0, 'dex')).toEqual(['dex']);
    expect(assignAbility(['', ''], 1, 'int')).toEqual(['', 'int']);
    expect(assignAbility(['con', 'int'], 0, 'int')).toEqual(['int', 'con']);
    expect(assignAbility(['con', ''], 1, 'con')).toEqual(['', 'con']);
    expect(assignAbility(['con', ''], 0, '')).toEqual([]);
  });
  it('counts abilities, and is only done once every amount has one', () => {
    const from = ['con', 'int', 'wis'];
    const spec: ChoiceSpec = {
      id: 'x:alt', step: 'background', section: '', label: '', kind: 'alt', count: 1,
      options: [
        { value: '0', label: '+2 and +1', increase: { id: 'x:pick', weights: [2, 1], from } },
        { value: '1', label: '+1 to all three', increase: { id: 'x:pick', weights: [1, 1, 1], from, all: true } },
      ],
    };
    expect(increaseState(spec, {})).toMatchObject({ have: 0, need: 2, done: false });
    expect(increaseState(spec, { 'x:alt': ['0'], 'x:pick': ['', 'int'] })).toMatchObject({ have: 1, done: false });
    expect(increaseState(spec, { 'x:alt': ['0'], 'x:pick': ['con', 'int'] })).toMatchObject({ have: 2, done: true });
    expect(increaseState(spec, { 'x:alt': ['1'], 'x:pick': ['con', 'int'] })).toMatchObject({ have: 3, need: 3, done: true });
  });
});
