import { describe, expect, it } from 'vitest';
import { byStepOrder, firstStep, stepOrder } from '../model/steps';

describe('wizard step order', () => {
  it('follows the 2014 Player’s Handbook', () => {
    expect(stepOrder('2014')).toEqual(['species', 'class', 'abilities', 'background', 'details', 'equipment', 'spells', 'review']);
    expect(firstStep('2014')).toBe('species');
  });
  it('follows the 2024 Player’s Handbook', () => {
    expect(stepOrder('2024')).toEqual(['class', 'background', 'equipment', 'species', 'abilities', 'spells', 'details', 'review']);
    expect(firstStep('2024')).toBe('class');
  });
  it('sorts to-dos by step, keeping the order within a step', () => {
    const todos = [
      { step: 'species' as const, text: 'a' },
      { step: 'class' as const, text: 'b' },
      { step: 'class' as const, text: 'c' },
    ];
    expect(byStepOrder(todos, '2024').map((t) => t.text)).toEqual(['b', 'c', 'a']);
    expect(byStepOrder(todos, '2014').map((t) => t.text)).toEqual(['a', 'b', 'c']);
  });
});
