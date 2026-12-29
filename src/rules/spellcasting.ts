/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DataView } from '../data/view';
import { type Any, lcKey, parseRef, refOf } from '../data/util';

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
  /** Whose spell lists it uses instead of its own ("Cleric;Druid"), as in a {@filter} link. */
  lists?: string;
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
  // A class that can't cast yet (a 2014 Paladin or Ranger at 1st level) doesn't make it a mix of casters.
  const nonPact = casters.filter((c) => c.info.progression && c.info.progression !== 'pact' && singleClassCasterLevel(c.info, c.level) > 0);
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
    // "*" is "whenever you take it" (Martial Adept).
    for (const [k, n] of Object.entries(prog)) if (k === '*' || Number(k) <= level) v = Math.max(v, Number(n));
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

/**
 * How many spellbook spells may be of each spell level or higher (index = spell level, 1–9).
 * The book: the spells you add at each class level must be of a level you can cast at that class level, so a
 * Wizard 5 has 6 + 2 spells from levels 1–2 (level 1 only), 2 + 2 from levels 3–4 (up to level 2) and 2 from level 5 (up to level 3).
 */
export function spellbookCaps(info: CasterInfo, level: number): number[] {
  const added = (info.entity.spellsKnownProgressionFixed ?? []) as number[];
  const caps = Array<number>(10).fill(0);
  for (let l = 1; l <= level; l++) for (let k = 1; k <= maxSpellLevel(info, l); k++) caps[k] += added[l - 1] ?? 0;
  return caps;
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

/** Older printings of each reprinted spell ("shining smite|xphb" → [Branding Smite (PHB)]). */
const olderPrintings = new WeakMap<Any[], Map<string, Any[]>>();
function olderVersions(view: DataView, sp: Any): Any[] {
  let m = olderPrintings.get(view.data.spells);
  if (!m) {
    m = new Map();
    for (const old of view.data.spells) {
      for (const r of old.reprintedAs ?? []) {
        const { name, source } = parseRef(typeof r === 'string' ? r : r?.uid ?? '');
        const k = lcKey(name, source);
        m.set(k, [...(m.get(k) ?? []), old]);
      }
    }
    olderPrintings.set(view.data.spells, m);
  }
  return m.get(lcKey(sp.name, sp.source)) ?? [];
}

/** The spell a rule refers to. 2024: an older printing becomes the reprint from your books. */
export function resolveSpell(view: DataView, ref: string): Any | undefined {
  const sp = view.findSpell(ref);
  if (!sp || view.settings.edition !== '2024' || view.allowed(sp)) return sp;
  const reprints = (sp.reprintedAs ?? []).map((r: any) => view.findSpell(typeof r === 'string' ? r : r?.uid));
  return reprints.find((r: Any | undefined) => r && view.allowed(r)) ?? sp;
}

/** The spells a homebrew class names itself: `classSpells: ["Fire Bolt", "Hex Blade|MyBook"]`. */
const namedByClass = new WeakMap<DataView, Map<Any, Set<string>>>();
function classSpells(view: DataView, cls: Any): Set<string> {
  let all = namedByClass.get(view);
  if (!all) namedByClass.set(view, (all = new Map()));
  let own = all.get(cls);
  if (!own) {
    const names = ((cls.classSpells ?? []) as unknown[]).filter((x): x is string => typeof x === 'string');
    // A name without a book is the Player's Handbook's, or else the class's own book's.
    const found = names.map((n) => view.findSpell(n) ?? (n.includes('|') ? undefined : view.findSpell(`${n}|${cls.source}`)));
    all.set(cls, (own = new Set(found.filter((x): x is Any => !!x).map(refOf))));
  }
  return own;
}

/** Is the spell on the class's own list (including additions from enabled books)? */
export function onClassList(view: DataView, sp: Any, cls: Any): boolean {
  if (cls.classSpells) {
    const own = classSpells(view, cls);
    if (own.has(refOf(sp)) || (view.settings.edition === '2024' && olderVersions(view, sp).some((o) => own.has(refOf(o))))) return true;
    // "The same list as this class": { className: "Ranger", classSource: "PHB" }
    for (const x of cls.classSpells as Any[]) {
      const other = x?.className && view.findClass(`${x.className}|${x.classSource ?? 'PHB'}`);
      if (other && other !== cls && !other.classSpells?.some((y: Any) => y?.className) && onClassList(view, sp, other)) return true;
    }
  }
  const enabled = (src: string) => view.settings.sources.some((x) => x.toUpperCase() === src.toUpperCase());
  const listed = (s: Any) => {
    const entry = view.data.spellLookup[String(s.source).toLowerCase()]?.[String(s.name).toLowerCase()];
    if (entry?.class?.[cls.source]?.[cls.name]) return true;
    // Spells added to a class list by other books (e.g. XGE spells for PHB classes)
    const variant = entry?.classVariant?.[cls.source]?.[cls.name];
    return !!variant && (variant.definedInSources ?? []).some(enabled);
  };
  // Homebrew spells list their classes on the spell itself.
  if ((sp.classes && spellHasClass(sp, cls)) || listed(sp)) return true;
  // 2024 rules with a class from an older book (e.g. Tasha's Artificer): its list names the older printings.
  return view.settings.edition === '2024' && cls.edition !== 'one' && olderVersions(view, sp).some(listed);
}

/** Homebrew spells whose book doesn't say which classes (or subclasses) have them. On the user's request every spellcaster may choose these. */
export function spellsWithoutClass(view: DataView): Any[] {
  const homebrew = new Set(view.data.sources.filter((x) => x.group === 'homebrew').map((x) => x.id));
  const named = new Set(view.data.classes.filter((c) => c.classSpells).flatMap((c) => [...classSpells(view, c)]));
  return view.spells.filter((s) => homebrew.has(s.source) && !named.has(refOf(s)) && !Object.values(s.classes ?? {}).some((list) => Array.isArray(list) && list.length));
}

/**
 * All spells a class can choose from: its list plus `extra` spells its subclass, species, background or feats add to it.
 * A subclass's always-prepared spells aren't choices, so they aren't included.
 */
export function classSpellList(view: DataView, cls: Any, sub?: Any, extra: Set<string> = new Set()): Any[] {
  const list = view.spells.filter((sp) => extra.has(refOf(sp)) || (sub && sp.classes && spellHasClass(sp, cls, sub)) || onClassList(view, sp, cls));
  const have = new Set(list.map(refOf));
  const more = [...extra].filter((r) => !have.has(r)).map((r) => view.findSpell(r)).filter(Boolean) as Any[];
  return more.length ? [...list, ...more].sort((a, b) => a.name.localeCompare(b.name)) : list;
}
