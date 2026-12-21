import { describe, expect, it } from 'vitest';
import { shortTodo } from '../ui/todos';

describe('shortTodo', () => {
  const one = ['Rogue'];
  it('drops the class prefix for a single class', () => {
    expect(shortTodo('Rogue: Choose 4 skills', one)).toBe('Choose 4 skills');
    expect(shortTodo('Rogue: choose a Rogue Subclass', one)).toBe('Choose a Rogue Subclass');
    expect(shortTodo('Rogue: starting proficiencies: Choose 4 skills', one)).toBe('Choose 4 skills');
  });
  it('folds "… for Feature" into the feature name', () => {
    expect(shortTodo('Rogue 1: Expertise: Choose 2 skills for Expertise (proficient skill)', one)).toBe('Expertise: choose 2 skills');
    expect(shortTodo('Rogue 1: Weapon Mastery: Choose 2 kinds of weapons for Weapon Mastery', one)).toBe('Weapon Mastery: choose 2 kinds of weapons');
  });
  it('keeps the class name when multiclassed', () => {
    expect(shortTodo('Rogue: Choose 4 skills', ['Rogue', 'Fighter'])).toBe('Rogue · Choose 4 skills');
  });
  it('leaves other warnings alone', () => {
    expect(shortTodo('Choose a species', one)).toBe('Choose a species');
  });
});
