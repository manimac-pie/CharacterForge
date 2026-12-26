/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Features you can use only so often between rests, beyond the class resources in resources.ts: read from the book's own
 * sentences ("You can use this feature a number of times equal to your Proficiency Bonus…"), with a table for the pools of
 * dice and points whose numbers aren't in one sentence.
 */
import { stripTags } from '../data/tags';
import { ABILITY_NAMES, type Ability, type Any, escapeRegExp } from '../data/util';
import { type ClassResource, resourceLine } from './resources';
import type { FeatureEntry } from './types';

export type LimitedUse = Pick<ClassResource, 'name' | 'count' | 'unit' | 'recovery' | 'note'> & {
  /** For a spell you can cast for free: the feature or feat that lets you. */
  from?: string;
};

export interface UsesEnv {
  mod: (a: Ability) => number;
  pb: number;
  /** The level that counts for this feature: its class's, or the character's for a species or feat. */
  level: number;
  /** The class it comes from ("Paladin"). */
  cls?: string;
  /** The book of that class, subclass or feat. */
  source?: string;
  /** Has a feature with this name. */
  has?: (name: string) => boolean;
}

const LONG = 'Long Rest';
const EITHER = 'Short or Long Rest';
const ONE_BACK = `${LONG}; 1 back on a Short Rest`;
const step = (level: number, table: [number, number][]) => table.reduce((n, [lv, v]) => (level >= lv ? v : n), 0);
const PSI_DIE: [number, number][] = [[3, 6], [5, 8], [11, 10], [17, 12]];

type Pool = Partial<LimitedUse> & { count: number; recovery: string };
/** By feature name and, where the books differ, its source. Undefined: nothing of its own to count. */
const POOLS: Record<string, (e: UsesEnv) => Pool | undefined> = {
  'combat superiority': (e) => ({ name: 'Superiority Dice', count: step(e.level, [[3, 4], [7, 5], [15, 6]]), unit: 'dice', note: `d${step(e.level, [[3, 8], [10, 10], [18, 12]])}`, recovery: EITHER }),
  'feat martial adept': () => ({ name: 'Superiority Die (Martial Adept)', count: 1, unit: 'dice', note: 'd6', recovery: EITHER }),
  'superior technique': () => ({ name: 'Superiority Die (Superior Technique)', count: 1, unit: 'dice', note: 'd6', recovery: EITHER }),
  'psionic power|tce': (e) => ({ name: 'Psionic Energy Dice', count: 2 * e.pb, unit: 'dice', note: `d${step(e.level, PSI_DIE)}`, recovery: `${LONG}; 1 back as a bonus action, once per ${EITHER}` }),
  'psionic power|xphb': (e) => ({ name: 'Psionic Energy Dice', count: step(e.level, [[3, 4], [5, 6], [9, 8], [13, 10], [17, 12]]), unit: 'dice', note: `d${step(e.level, PSI_DIE)}`, recovery: ONE_BACK }),
  'healing light': (e) => ({ count: 1 + e.level, unit: 'dice', note: 'd6', recovery: LONG }),
  'balm of the summer court': (e) => ({ count: e.level, unit: 'dice', note: 'd6', recovery: LONG }),
  'warrior of the gods|xphb': (e) => ({ count: step(e.level, [[3, 4], [6, 5], [12, 6], [17, 7]]), unit: 'dice', note: 'd12', recovery: LONG }),
  portent: (e) => ({ count: e.level >= 14 ? 3 : 2, unit: 'dice', note: 'd20', recovery: LONG }),
  'arcane ward': (e) => ({ count: Math.max(0, 2 * e.level + e.mod('int')), unit: 'HP pool', recovery: LONG }),
  'power surge': (e) => ({ count: Math.max(1, e.mod('int')), recovery: 'back to 1 on a Long Rest', note: 'at most' }),
  'experimental elixir|tce': (e) => ({ count: step(e.level, [[3, 1], [6, 2], [15, 3]]), unit: 'items', recovery: LONG }),
  'experimental elixir|efa': (e) => ({ count: step(e.level, [[3, 2], [5, 3], [9, 4], [15, 5]]), unit: 'items', recovery: LONG }),
  // 6th level: "You can now cast one 1st-level spell from each lunar phase … once without expending a spell slot".
  'lunar embodiment': (e) => ({ count: 1, note: e.level >= 6 ? 'for each phase: a free 1st-level spell' : 'a free 1st-level spell of your phase', recovery: LONG }),
  'waxing and waning': () => undefined,
  'phantasmal creatures': () => ({ count: 1, note: 'each: Summon Beast, Summon Fey', recovery: LONG }),
  'natural recovery|xphb': () => ({ count: 1, note: 'each: a free Circle spell, and spell slots', recovery: LONG }),
  'tides of chaos|xphb': () => ({ count: 1, note: 'or cast a Sorcerer spell with a spell slot', recovery: LONG }),
  'channel divinity: harness divine power': (e) => ({ name: 'Harness Divine Power', count: step(e.level, e.cls === 'Paladin' ? [[3, 1], [7, 2], [15, 3]] : [[2, 1], [6, 2], [18, 3]]), recovery: LONG }),
  'indomitable|tce': (e) => ({ count: step(e.level, [[11, 1], [18, 2]]), recovery: LONG }),
  'indomitable improvement': () => undefined,
  // It gives the runes themselves a second use.
  'master of runes': () => undefined,
  'feat lucky|phb': () => ({ name: 'Luck Points', count: 3, unit: 'points', recovery: LONG }),
  'feat lucky|xphb': (e) => ({ name: 'Luck Points', count: e.pb, unit: 'points', recovery: LONG }),
  // Battle Medic uses up a Healer's Kit, which has ten uses.
  'feat healer|xphb': () => ({ name: 'Battle Medic', count: 10, recovery: "with a new Healer's Kit" }),
  'feat healer|phb': () => ({ name: "Healer's Kit (Healer)", count: 10, recovery: "with a new Healer's Kit" }),
  'feat metamagic adept': () => ({ name: 'Sorcery Points (Metamagic Adept)', count: 2, unit: 'points', note: 'only for Metamagic', recovery: LONG }),
  'feat potent dragonmark': () => ({ count: 1, note: 'extra slot for dragonmark spells', recovery: EITHER }),
  'feat cartomancer': () => ({ name: 'Hidden Ace', count: 1, recovery: LONG }),
};

const REST = String.raw`(?:finish|complete|take|start)(?:es|s)?\s+a\s+(short or long|long or short|short|long)\s+rest`;
const restOf = (s: string): string | undefined => {
  const m = new RegExp(REST, 'i').exec(s);
  return m ? (/short/i.test(m[1]) ? (/long/i.test(m[1]) ? EITHER : 'Short Rest') : LONG) : undefined;
};
const WORDS: Record<string, number> = { once: 1, one: 1, twice: 2, two: 2, 'two times': 2, thrice: 3, three: 3, 'three times': 3, four: 4, 'four times': 4, five: 5 };

/** "your Charisma modifier", "twice your proficiency bonus", "1 + your Charisma modifier" */
function amount(text: string, e: UsesEnv): number | undefined {
  const m = /^(?:(twice|half) |(\d+) (?:\+|plus) )?(?:your|the sidekick's|its) (?:(proficiency bonus)|(\w+) modifier)/i.exec(text);
  if (!m) return undefined;
  const ability = m[4] && (Object.entries(ABILITY_NAMES).find(([, n]) => n.toLowerCase() === m[4].toLowerCase())?.[0] as Ability | undefined);
  if (!m[3] && !ability) return undefined;
  const base = m[3] ? e.pb : e.mod(ability as Ability);
  const n = (/twice/i.test(m[1] ?? '') ? base * 2 : /half/i.test(m[1] ?? '') ? Math.floor(base / 2) : base) + Number(m[2] ?? 0);
  return Math.max(/minimum of twice/i.test(text) ? 2 : /minimum of (once|one|1)\b/i.test(text) ? 1 : 0, n);
}

/** Headings that say how often, not what. */
const PLAIN_HEADING = /\buses?\b|\busing\b|^(activat|durat|recharg)/i;

interface Found {
  heading?: string;
  count: number;
  recovery: string;
  note?: string;
}

/** Another way to get a use back: "unless you spend 5 sorcery points", "or until you expend a spell slot", "You can also restore your use of it by expending one Superiority Die". */
function orNote(text: string): string | undefined {
  const cut = (s: string) => s.replace(/ (?:to|on|as part of) .*$/, '').trim();
  const m =
    /\bunless you ((?:spend|expend|use|destroy) [^.(]+)/i.exec(text) ??
    /\brest,? or (?:until )?you ((?:spend|expend|cast|destroy) [^.(]+)/i.exec(text) ??
    /\balso (expend [^.(]+)(?:\([^)]*\) )?to restore your use\b/i.exec(text);
  if (m) return `or ${cut(m[1])}`;
  const by = /\brestore (?:your|a|one) use of (?:it|this feature|the feature) by (expend|cast)ing ([^.(]+)/i.exec(text);
  return by ? `or ${by[1].toLowerCase()} ${by[2].trim()}` : undefined;
}

/** What one paragraph limits. */
function inParagraph(text: string, e: UsesEnv, skip: (sentence: string, paragraph: string) => boolean): Omit<Found, 'heading'> | undefined {
  // "Starting at 5th level, …", "When you reach character levels 3 and 5, you learn a higher-level spell": not yet.
  const all = text.split(/(?<=[.!?])\s+/);
  const early = (x: string) => {
    const m = /\b(?:starting at|when you reach|beginning at|once you reach|^at) (?:character )?(?:levels? (\d+)|(\d+)(?:st|nd|rd|th) level)/i.exec(x);
    return !!m && Number(m[1] ?? m[2]) > e.level;
  };
  const first = all.findIndex(early);
  if (first === 0) return undefined;
  if (first >= 0 && /\bspells?\b|\bcast\b/i.test(all[first]) && !all.slice(0, first).some((x) => /\bcast\b/i.test(x))) return undefined;
  const sentences = all.filter((x) => !early(x));
  const back = sentences.find((s) => /\b(regain|restored)/i.test(s) && restOf(s));
  const recovery = () => {
    const every = sentences.find((s) => /\bregains? (all|any|your|the|expended|it)\b|\brestored\b/i.test(s) && restOf(s)) ?? back;
    const one = sentences.some((s) => /regain (one|1) [^.]*\bshort rest/i.test(s));
    const rest = every && (/regain (?:one|1)[^.]*short rest, and [^.]*long rest/i.test(every) ? LONG : restOf(every));
    return rest && (one && rest === LONG ? `${LONG}; 1 back on a Short Rest` : rest);
  };
  for (const s of sentences) {
    const times = /number of times(?: per day)? equal to (.+)/i.exec(s);
    if (times && recovery() && !skip(s, text)) {
      const count = amount(times[1], e);
      if (count !== undefined) return { count, recovery: recovery()!, note: orNote(text) };
    }
    const fixed = /\b(?:use|do|take|invoke|have|cast)\b[^.]*?\b(twice|(?:two|three|four)(?: times| uses))\b/i.exec(s);
    if (fixed && back && /\buses?\b/i.test(back) && !skip(s, text)) return { count: WORDS[fixed[1].toLowerCase().replace(/ uses$/, '')], recovery: recovery()! };
  }
  for (const s of sentences) {
    const rest = restOf(s);
    if (!rest || skip(s, text)) continue;
    // About a creature, not about you: "you can't use this feature on that creature again until…"
    if (/\b(?:on|against|to|from) (?:(?:that|the|a|the same) (?:creature|attacker|target)|it|them)\b[^.]*\bagain\b/i.test(s) || /\b(?:creature|target)\b[^.]*can't (?:benefit|gain|regain)/i.test(s)) continue;
    const once =
      /\b(?:can't|cannot)\b[^.]*\b(?:until|unless)\b/i.test(s) ||
      /\bmust (?:then )?(?:finish|complete)\b[^.]*\b(?:before|to|again)\b/i.test(s) ||
      /\bregain the (?:ability|use)\b/i.test(s) ||
      /\bagain (?:after|when|once) you (?:finish|complete)\b/i.test(s) ||
      /\bno creature can benefit from it until\b/i.test(s);
    if (!once) continue;
    // "You can cast each of them once without a spell slot."
    const each = /\bcast each of (?:them|these|those)\b|\bcast that spell with it again\b/i.test(text);
    return { count: 1, recovery: rest, note: orNote(text) ?? (each ? 'each spell' : undefined) };
  }
  return undefined;
}

/** The text with what it only points to put in its place (Defensive Field in the Guardian armor), except options you choose from. */
export function resolved(entries: unknown[] | undefined, find: (ref: Any) => Any | undefined): unknown[] | undefined {
  const walk = (n: any, depth: number): any => {
    if (Array.isArray(n)) return n.map((x) => walk(x, depth));
    if (!n || typeof n !== 'object' || n.type === 'options') return n;
    const to = depth < 3 && /^ref/.test(n.type ?? '') ? find(n) : undefined;
    if (to) return { type: 'entries', name: to.name, entries: walk(to.entries ?? [], depth + 1) };
    return n.entries || n.items ? { ...n, ...(n.entries && { entries: walk(n.entries, depth) }), ...(n.items && { items: walk(n.items, depth) }) } : n;
  };
  return entries && walk(entries, 0);
}

/** A feature's limited uses. `freeSpell`: a sentence about casting a spell that the spell list already says this of; `without`: an option that wasn't picked. */
export function usesOf(f: FeatureEntry, e: UsesEnv, freeSpell: (sentence: string, paragraph: string) => boolean = () => false, without: (heading: string) => boolean = () => false): LimitedUse[] {
  const key = `${f.source === 'Feat' ? 'feat ' : ''}${f.name.toLowerCase()}`;
  const pool = POOLS[`${key}|${(e.source ?? '').toLowerCase()}`] ?? POOLS[key];
  if (pool) {
    const p = pool(e);
    return p ? [{ name: f.name, unit: 'uses', ...p }] : [];
  }
  const out: LimitedUse[] = [];
  const found: Found[] = [];
  const walk = (n: any, heading?: string) => {
    if (!n) return;
    if (Array.isArray(n)) {
      // The number can stand in one paragraph and the rest that brings it back in the next.
      const strings = n.filter((x) => typeof x === 'string').map(stripTags);
      const each = strings.map((t) => inParagraph(t, e, freeSpell)).filter((x) => !!x);
      const all = each.length || strings.length < 2 ? each : [inParagraph(strings.join(' '), e, freeSpell)].filter((x) => !!x);
      found.push(...all.map((x) => ({ ...x, heading })));
      n.filter((x) => x && typeof x === 'object').forEach((x) => walk(x, heading));
      return;
    }
    if (typeof n !== 'object' || n.type === 'table') return;
    const name = typeof n.name === 'string' ? stripTags(n.name).replace(/[.:]$/, '') : undefined;
    const inside = name && POOLS[name.toLowerCase()]?.(e);
    if (inside) return void out.push({ name, unit: 'uses', ...inside });
    if (name && without(name)) return;
    walk(n.entries ?? n.items ?? (n.entry ? [n.entry] : undefined), name && !PLAIN_HEADING.test(name) ? name : heading);
  };
  walk(f.entries);
  const several = new Set(found.map((x) => x.heading)).size > 1;
  // An armor model's pick is called "Armor Model: Guardian"; what's limited is its Defensive Field.
  const own = f.pick && !/^Perfected Armor/.test(f.name) ? f.name.replace(/^.*?: /, '') : f.name;
  for (const x of found) {
    const name = x.heading && x.heading !== own && (several || f.pick) ? (f.pick ? x.heading : `${f.name}: ${x.heading}`) : own;
    if (!out.some((o) => o.name === name)) out.push({ name, count: x.count, unit: 'uses', recovery: x.recovery, note: x.note });
  }
  // Rune Knight, 15th level: "You can invoke each rune you know … twice, rather than once".
  if (/ rune$/i.test(f.name) && e.has?.('Master of Runes')) for (const x of out) x.count = 2;
  return out;
}

/** What a later feature does for an earlier one: "When you finish a Short Rest, you regain one expended use of your Flash of Genius feature." */
function quicker(uses: LimitedUse[], features: FeatureEntry[], text: (f: FeatureEntry) => string) {
  for (const f of features)
    for (const s of text(f).split(/(?<=[.!?])\s+/)) {
      const m = /\bregain (one|all)(?: of)?(?: your)? expended uses? of (?:your |the )?(.+)/i.exec(s);
      if (!m || restOf(s) === undefined || !/short/i.test(restOf(s)!)) continue;
      for (const u of uses)
        if (u.recovery === LONG && u.name !== f.name && m[2].toLowerCase().startsWith(u.name.toLowerCase())) u.recovery = /one/i.test(m[1]) ? ONE_BACK : EITHER;
    }
}

const flat = (n: any): string => (typeof n === 'string' ? stripTags(n) : Array.isArray(n) ? n.map(flat).join(' ') : n && typeof n === 'object' ? flat(n.entries ?? n.items ?? n.entry) : '');
/** These say nothing you'd count yourself: slots and spells have their own place on a sheet. */
const GENERAL = /^(spellcasting|pact magic|ability score improvement|mystic arcanum.*|.* spells)$/i;

export interface UsesOptions {
  features: FeatureEntry[];
  /** Which class, book and level a feature belongs to. */
  env: (f: FeatureEntry) => UsesEnv;
  /** The class resources, which come first and aren't repeated. */
  resources: ClassResource[];
  /** Has the character got this one yet, and is it anything but spells that are listed elsewhere? */
  counts: (f: FeatureEntry) => boolean;
  /** Spells you can cast without a slot so many times. */
  casts: { names: string[]; each: boolean; count: number; rest: 'long' | 'short'; from: string }[];
  /** Options the character didn't pick for a feature. */
  without: (f: FeatureEntry, heading: string) => boolean;
}

/** Whether a feature's text names a spell ("{@spell misty step|xphb}"). */
const names = (f: FeatureEntry, spell: string): boolean => new RegExp(`\\{@spell ${escapeRegExp(spell)}[|}]`, 'i').test(JSON.stringify(f.entries ?? ''));
const FREE = 'without a spell slot';

/** Everything with limited uses on this character: class resources, then subclass, species and feats. */
export function limitedUses(o: UsesOptions): LimitedUse[] {
  const out: LimitedUse[] = [];
  for (const f of o.features) {
    if (GENERAL.test(f.name) || !o.counts(f) || (!f.pick && /\d$/.test(f.source) && o.without(f, f.name))) continue;
    const e = o.env(f);
    if (o.resources.some((r) => r.cls === e.cls && [r.name, r.feature.name].includes(f.name))) continue;
    const listed = o.casts.some((c) => c.from.startsWith(f.name.split(';')[0]) || c.names.some((n) => names(f, n)));
    const freeSpell = (s: string, paragraph: string) => listed && (/\bcast/i.test(s) || (/\bdo so\b/i.test(s) && /\bcast\b/i.test(paragraph)));
    for (const u of usesOf(f, e, freeSpell, (heading) => o.without(f, heading) || o.resources.some((r) => r.cls === e.cls && r.feature.name === heading))) {
      const at = out.findIndex((x) => x.name === u.name);
      if (at < 0) out.push(u);
      else out[at] = u; // the same feature again at a higher level
    }
  }
  quicker(out, o.features, (f) => flat(f.entries));
  const casts = o.casts.flatMap((c): LimitedUse[] =>
    (c.each ? c.names.map((n) => [n]) : [c.names]).flatMap((spells) => {
      const about = o.features.filter((f) => spells.some((n) => names(f, n))).map((f) => flat(f.entries));
      // Tranquility: you're under a sanctuary spell after a rest, without casting anything.
      if (about.length && !about.some((t) => /\bcast/i.test(t))) return [];
      const text = about.flatMap((t) => t.split(/(?<=[.!?])\s+/)).find((s) => /\bcast\b/i.test(s) && orNote(s));
      const free = about.some((t) => /\bonce using a warlock spell slot\b/i.test(t)) ? 'with a spell slot' : FREE;
      return [{ name: spells.join(' or '), count: c.count, unit: 'uses', recovery: c.rest === 'short' ? EITHER : LONG, note: [free, text && orNote(text)].filter(Boolean).join(', '), from: c.from }];
    }),
  );
  return [...o.resources.filter((r) => !r.sharedWith), ...out, ...casts.filter((c, i) => casts.findIndex((x) => x.name === c.name) === i)];
}

/** For a small box: "Lay on Hands: 25 HP pool (Long Rest)", with what you can do just once put together by the rest it needs. */
export function limitedLines(list: LimitedUse[]): string[] {
  const single = (u: LimitedUse) => u.count === 1 && u.unit === 'uses' && (!u.note || u.note === FREE);
  const rests = [...new Set(list.filter(single).map((u) => u.recovery))].filter((r) => list.filter((u) => single(u) && u.recovery === r).length > 1);
  return [
    ...list.filter((u) => !single(u) || !rests.includes(u.recovery)).map(resourceLine),
    ...rests.map((r) => `Once per ${r}: ${list.filter((u) => single(u) && u.recovery === r).map((u) => u.name).join(', ')}`),
  ];
}
