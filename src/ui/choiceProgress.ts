import type { ChoiceSpec } from '../rules/types';

/** How many of a choice's picks are made, and whether it's complete. */
export function choiceProgress(spec: ChoiceSpec, value: string[]) {
  const have = value.filter((v) => spec.options.some((o) => o.value === v)).length;
  const need = Math.min(spec.count, spec.options.length);
  return { have, need, done: have >= need && (!!spec.weights || have <= spec.count) };
}
