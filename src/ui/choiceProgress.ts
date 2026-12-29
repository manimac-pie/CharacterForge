import type { Character } from '../model/character';
import type { WizardStep } from '../model/steps';
import type { Sheet } from '../rules/derive';
import { type AbilityIncrease, type ChoiceSpec, picksNeeded } from '../rules/types';

/** How many of a choice's picks are made, and whether it's complete. */
export function choiceProgress(spec: ChoiceSpec, value: string[]) {
  const have = value.filter((v) => spec.options.some((o) => o.value === v)).length;
  const need = picksNeeded(spec);
  const wrong = spec.options.some((o) => o.problem && value.includes(o.value));
  return { have, need, done: !wrong && have >= need && (!!spec.weights || have <= spec.count) };
}

/** Choices to show on their own: ability picks that belong to a "+2 to one / +1 to two" choice are shown inside it. */
export function shownSpecs(specs: ChoiceSpec[]): ChoiceSpec[] {
  const inside = new Set(specs.flatMap((s) => s.options.flatMap((o) => o.increase?.id ?? [])));
  return specs.filter((s) => !inside.has(s.id));
}

/** Is this an ability score increase, shown as a list per amount? */
export const isIncrease = (spec: ChoiceSpec) => (spec.kind === 'ability' && !!spec.weights) || spec.options.some((o) => o.increase);

const LONG_KINDS = new Set(['spell', 'feat', 'optfeature', 'item', 'beast']);
/** Is this chosen from a list with descriptions beside it, which needs the whole width? */
export const isLongList = (spec: ChoiceSpec) => !isIncrease(spec) && (LONG_KINDS.has(spec.kind ?? '') || spec.options.length > 30);

const TAB_CATS = new Set(['skill', 'tool', 'language', 'mixed']);
/** A long list of skills, tools or languages: a tab per kind over a short grid. */
export const isTabbed = (spec: ChoiceSpec) => isLongList(spec) && TAB_CATS.has(spec.profCat ?? spec.kind ?? '');

/**
 * Where an ability score increase stands. `mode`: the way to increase that's in use (the first one until you pick);
 * `picks`: the ability in each weight's slot, '' when still open.
 */
export function increaseState(spec: ChoiceSpec, choices: Record<string, string[]>) {
  const modes = spec.options.some((o) => o.increase) ? spec.options : undefined;
  const chosen = modes?.find((o) => o.value === choices[spec.id]?.[0]);
  const mode = chosen ?? modes?.[0];
  const inc: AbilityIncrease | undefined = modes ? mode?.increase : { id: spec.id, weights: spec.weights ?? [], from: spec.options.map((o) => o.value) };
  const stored = inc ? (choices[inc.id] ?? []) : [];
  const picks = !inc ? [] : inc.all ? (chosen ? inc.from : []) : inc.weights.map((_, i) => (inc.from.includes(stored[i]) ? stored[i] : ''));
  const need = inc ? Math.min(inc.weights.length, inc.from.length) : 1;
  const have = inc ? picks.filter(Boolean).length : chosen ? 1 : 0;
  const wrong = spec.options.some((o) => o.problem && picks.includes(o.value));
  return { modes, chosen, mode, inc, picks, have, need, done: !wrong && (!modes || !!chosen) && have >= need };
}

/** Progress of a shown choice, counting an ability score increase by its abilities. */
export function shownProgress(spec: ChoiceSpec, choices: Record<string, string[]>) {
  return isIncrease(spec) ? increaseState(spec, choices) : choiceProgress(spec, choices[spec.id] ?? []);
}

/** The picks after choosing an ability for one of the amounts; if another amount had it, the two swap. */
export function assignAbility(picks: string[], slot: number, a: string): string[] {
  const next = [...picks];
  const other = a ? next.indexOf(a) : -1;
  if (other >= 0) next[other] = next[slot];
  next[slot] = a;
  return next.some(Boolean) ? next : [];
}

/** How many picks a choice still needs (a finished-looking choice with a problem counts as one). */
export function picksLeft(spec: ChoiceSpec, choices: Record<string, string[]>): number {
  const p = shownProgress(spec, choices);
  return p.done ? 0 : Math.max(1, p.need - p.have);
}

/** Is this to-do on that page? The Abilities page also shows every ability score increase, whichever step it comes from. */
export function onStep(w: Sheet['warnings'][number], step: WizardStep, sheet: Sheet): boolean {
  if (w.step === step) return true;
  const spec = step === 'abilities' && w.spec ? sheet.analysis.specs.find((s) => s.id === w.spec) : undefined;
  return !!spec && isIncrease(spec);
}

/** The class or background still to choose before the Equipment page is complete. */
export const gearMissing = (sheet: Sheet, step: WizardStep): 'class' | 'background' | undefined => (step === 'equipment' ? sheet.analysis.gear.parts.find((p) => !p.name)?.of : undefined);

/** Everything left to choose (on one page, or in all), in picks, so every "4 to choose" counts the same way. */
export function leftToChoose(sheet: Sheet, char: Character, step?: WizardStep): number {
  return sheet.warnings
    .filter((w) => !step || onStep(w, step, sheet))
    .reduce((n, w) => {
      const spec = w.spec ? sheet.analysis.specs.find((s) => s.id === w.spec) : undefined;
      return n + (spec ? Math.max(1, picksLeft(spec, char.choices)) : 1);
    }, 0);
}
