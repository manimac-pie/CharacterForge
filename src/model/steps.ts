import type { StepId } from '../rules/types';
import type { Edition } from './settings';

export type WizardStep = StepId | 'review';

/**
 * Wizard pages in each Player's Handbook's own order. Spells isn't a step of its own in either book:
 * 2024 covers it in step 5 (Fill In Details); 2014 has no place for it, so it follows the book's steps.
 */
const STEP_ORDER: Record<Edition, WizardStep[]> = {
  // PHB 2014 ch. 1: race, class, ability scores, describe your character (background, details), equipment
  '2014': ['species', 'class', 'abilities', 'background', 'details', 'equipment', 'spells', 'review'],
  // PHB 2024 ch. 2: class, origin (background, equipment, species, languages), ability scores, alignment, details
  '2024': ['class', 'background', 'equipment', 'species', 'abilities', 'spells', 'details', 'review'],
};

export const stepOrder = (edition: Edition): WizardStep[] => STEP_ORDER[edition];
export const firstStep = (edition: Edition): WizardStep => STEP_ORDER[edition][0];

/** Sort to-dos into the order their steps come up, keeping the order within a step. */
export function byStepOrder<T extends { step: StepId }>(items: T[], edition: Edition): T[] {
  const order = stepOrder(edition);
  return [...items].sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step));
}
