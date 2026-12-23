import { describe, expect, it } from 'vitest';
import { accepts, liveValue, settledValue } from '../ui/numberRules';

const score = { min: 1, max: 30 };
const coins = { min: 0, max: Infinity, emptyValue: 0 };
const hp = { min: 1, max: 8, allowEmpty: true };

describe('typing into a number box', () => {
  it('lets the box be emptied mid-edit without snapping to a number', () => {
    expect(accepts('', score)).toBe(true);
    expect(liveValue('', score)).toBeUndefined();
    // Clearing 15 and typing 8 gives 8 (it used to snap to 1 and become 18).
    expect(liveValue('8', score)).toBe(8);
  });

  it('waits until you leave before fixing a number past the limit', () => {
    expect(liveValue('35', score)).toBeUndefined();
    expect(settledValue('35', 15, score)).toBe(30);
    expect(settledValue('0', 15, score)).toBe(1);
  });

  it('settles an empty box by its rules', () => {
    expect(settledValue('', 15, score)).toBe(15);
    expect(settledValue('', 12, coins)).toBe(0);
    expect(settledValue('', 5, hp)).toBeUndefined();
  });

  it('takes digits only, and a minus only where negatives are allowed', () => {
    expect(accepts('1.5', coins)).toBe(false);
    expect(accepts('1e3', coins)).toBe(false);
    expect(accepts('-', coins)).toBe(false);
    expect(accepts('-', { min: -20, max: 20 })).toBe(true);
    expect(liveValue('-2', { min: -20, max: 20 })).toBe(-2);
    expect(liveValue('05', coins)).toBe(5);
  });
});
