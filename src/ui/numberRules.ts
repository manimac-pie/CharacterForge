/** What a NumberField accepts while you type, and what it settles on when you leave it. */
export interface NumberRules {
  min: number;
  max: number;
  /** Left empty, the value becomes undefined (for optional numbers). */
  allowEmpty?: boolean;
  /** Left empty, the value becomes this (coins: 0). Otherwise it goes back to what it was. */
  emptyValue?: number;
}

const whole = (t: string) => (/^-?\d+$/.test(t.trim()) ? Number(t.trim()) : undefined);

/** Can the box show this text? Digits only, and a leading minus where negatives are allowed. Empty is fine mid-edit. */
export const accepts = (text: string, r: NumberRules): boolean => (r.min < 0 ? /^-?\d*$/ : /^\d*$/).test(text);

/** The number to pass on while typing: only a whole number within the limits (so "" or "35" of 30 wait for leaving). */
export function liveValue(text: string, r: NumberRules): number | undefined {
  const n = whole(text);
  return n !== undefined && n >= r.min && n <= r.max ? n : undefined;
}

/** The value once you leave the box: past a limit is brought within it; empty uses the rules, else the old value. */
export function settledValue(text: string, old: number | undefined, r: NumberRules): number | undefined {
  const n = whole(text);
  if (n !== undefined) return Math.min(r.max, Math.max(r.min, n));
  if (r.allowEmpty) return undefined;
  return r.emptyValue ?? old;
}
