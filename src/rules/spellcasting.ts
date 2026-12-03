/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DataView } from '../data/view';
import type { Any } from '../data/util';

/** Standard multiclass spellcaster table: caster level → slots per spell level 1–9. */
export const SLOT_TABLE: number[][] = [
  [],
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

export function slotsForCasterLevel(lvl: number): number[] {
  const row = SLOT_TABLE[Math.max(0, Math.min(20, lvl))] ?? [];
  return Array.from({ length: 9 }, (_, i) => row[i] ?? 0);
}

export const PACT_SLOTS = [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4];
export const PACT_LEVEL = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5];

export type Progression = 'full' | '1/2' | '1/3' | 'pact' | 'artificer' | undefined;

export interface CasterInfo {
  progression: Progression;
  ability?: string;
  /** Uses 2024 rounding (half casters round up). */
  modern: boolean;
  entity: Any; // class or subclass providing casting
}

/** Returns who provides spellcasting for a class entry (class itself, or subclass like Eldritch Knight). */
export function casterInfo(cls: Any | undefined, sub: Any | undefined): CasterInfo | undefined {
  if (cls?.casterProgression) {
    return { progression: cls.casterProgression, ability: cls.spellcastingAbility, modern: cls.edition === 'one', entity: cls };
  }
  if (sub?.casterProgression) {
    return { progression: sub.casterProgression, ability: sub.spellcastingAbility, modern: cls?.edition === 'one' || sub.edition === 'one', entity: sub };
  }
  return undefined;
}

/** Caster level for a single-class character of this progression (used for spell access). */
export function singleClassCasterLevel(info: CasterInfo, level: number): number {
  switch (info.progression) {
    case 'full':
      return level;
    case 'artificer':
      return Math.ceil(level / 2);
    case '1/2':
      return !info.modern && level < 2 ? 0 : Math.ceil(level / 2);
    case '1/3':
      return level < 3 ? 0 : Math.ceil(level / 3);
    default:
      return 0;
  }
}

/** Contribution to the combined multiclass caster level. */
export function multiclassCasterLevel(info: CasterInfo, level: number): number {
  switch (info.progression) {
    case 'full':
      return level;
    case 'artificer':
      return Math.ceil(level / 2);
    case '1/2':
      return info.modern ? Math.ceil(level / 2) : Math.floor(level / 2);
    case '1/3':
      return Math.floor(level / 3);
    default:
      return 0;
  }
}

export function maxSpellLevel(info: CasterInfo, level: number): number {
  if (info.progression === 'pact') return PACT_LEVEL[level - 1] ?? 0;
  const slots = slotsForCasterLevel(singleClassCasterLevel(info, level));
  let max = 0;
  slots.forEach((n, i) => {
    if (n > 0) max = i + 1;
  });
  return max;
}

export interface SlotResult {
  slots: number[]; // levels 1..9
  pact?: { count: number; level: number };
}

export function computeSlots(casters: { info: CasterInfo; level: number }[]): SlotResult {
  const nonPact = casters.filter((c) => c.info.progression && c.info.progression !== 'pact');
  let slots = slotsForCasterLevel(0);
  if (nonPact.length === 1) {
    slots = slotsForCasterLevel(singleClassCasterLevel(nonPact[0].info, nonPact[0].level));
  } else if (nonPact.length > 1) {
    slots = slotsForCasterLevel(nonPact.reduce((s, c) => s + multiclassCasterLevel(c.info, c.level), 0));
  }
  const pact = casters.find((c) => c.info.progression === 'pact');
  return {
    slots,
    pact: pact ? { count: PACT_SLOTS[pact.level - 1] ?? 0, level: PACT_LEVEL[pact.level - 1] ?? 0 } : undefined,
  };
}

function progressionAt(prog: any, level: number): number {
  if (Array.isArray(prog)) return prog[Math.min(prog.length, level) - 1] ?? 0;
  if (prog && typeof prog === 'object') {
    let v = 0;
    for (const [k, n] of Object.entries(prog)) if (Number(k) <= level) v = Math.max(v, Number(n));
    return v;
  }
  return 0;
}
export { progressionAt };

/** Evaluates 5etools prepared formulas like "<$level$> / 2 + <$cha_mod$>". */
export function evalPreparedFormula(formula: string, level: number, mods: Record<string, number>): number {
  const expr = formula
    .replace(/<\$level\$>/g, String(level))
    .replace(/<\$(\w+)_mod\$>/g, (_m, ab: string) => String(mods[ab] ?? 0));
  if (!/^[\d\s+\-*/().]+$/.test(expr)) return 1;
  // Division in 5e always rounds down; evaluate manually with floor on "/".
  try {
    const val = Function(`"use strict"; return (${expr.replace(/(\d+)\s*\/\s*(\d+)/g, 'Math.floor($1/$2)')});`)() as number;
    return Math.max(1, Math.floor(val));
  } catch {
    return 1;
  }
}

export interface SpellCounts {
  cantrips: number;
  /** Spells known (known casters) or spellbook size (wizard). 0 if not applicable. */
  known: number;
  /** Prepared count (prepared casters). 0 if not applicable. */
  prepared: number;
  spellbook: boolean;
  maxLevel: number;
}

export function spellCounts(info: CasterInfo, level: number, mods: Record<string, number>): SpellCounts {
  const e = info.entity;
  const cantrips = progressionAt(e.cantripProgression, level);
  const spellbook = Array.isArray(e.spellsKnownProgressionFixed);
  let known = 0;
  let prepared = 0;
  if (spellbook) {
    known = (e.spellsKnownProgressionFixed as number[]).slice(0, level).reduce((s, n) => s + n, 0);
  } else if (e.spellsKnownProgression) {
    known = progressionAt(e.spellsKnownProgression, level);
  }
  if (e.preparedSpellsProgression) prepared = progressionAt(e.preparedSpellsProgression, level);
  else if (typeof e.preparedSpells === 'string') prepared = evalPreparedFormula(e.preparedSpells, level, mods);
  return { cantrips, known, prepared, spellbook, maxLevel: maxSpellLevel(info, level) };
}

/** Homebrew-style class lists on the spell: classes.fromClassList / fromClassListVariant / fromSubclass. */
export function spellHasClass(sp: Any, cls: Any, sub?: Any): boolean {
  const c = sp.classes ?? {};
  // Match by class name: homebrew often lists the 2024 classes even in its 2014 version.
  const matchCls = (x: Any) => x?.name?.toLowerCase() === String(cls.name).toLowerCase();
  if ([...(c.fromClassList ?? []), ...(c.fromClassListVariant ?? [])].some(matchCls)) return true;
  if (sub) {
    return (c.fromSubclass ?? []).some(
      (x: Any) => matchCls(x.class) && [sub.name, sub.shortName].some((n) => n && n.toLowerCase() === String(x.subclass?.name ?? x.subclass?.shortName ?? '').toLowerCase()),
    );
  }
  return false;
}

/** All spells on a class's list (optionally including a subclass's expanded list). */
export function classSpellList(view: DataView, cls: Any, sub?: Any): Any[] {
  const lookup = view.data.spellLookup;
  const enabled = new Set(view.settings.sources.map((x) => x.toUpperCase()));
  return view.spells.filter((sp) => {
    // Homebrew spells list their classes on the spell itself.
    if (sp.classes && spellHasClass(sp, cls, sub)) return true;
    const entry = lookup[String(sp.source).toLowerCase()]?.[String(sp.name).toLowerCase()];
    if (!entry) return false;
    if (entry.class?.[cls.source]?.[cls.name]) return true;
    // Spells added to a class list by other books (e.g. XGE spells for PHB classes)
    const variant = entry.classVariant?.[cls.source]?.[cls.name];
    if (variant && (variant.definedInSources ?? []).some((src: string) => enabled.has(src.toUpperCase()))) return true;
    if (sub) {
      const scs = entry.subclass?.[cls.source]?.[cls.name]?.[sub.source];
      if (scs && scs[sub.shortName ?? sub.name]) return true;
    }
    return false;
  });
}
