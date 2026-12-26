import type { Ability } from '../data/util';
import type { ClassState } from './analyze';
import { scaleFromClass } from './foundry';

/** A limited-use class feature and how much of it the character has at their current level. */
export interface ClassResource {
  /** The feature's name, as the book gives it ("Lay on Hands"). */
  name: string;
  /** The class it comes from ("Paladin"). */
  cls: string;
  /** The class level it was computed for. */
  level: number;
  /** The class feature that grants it and that feature's level (Sorcery Points come from "Font of Magic"). */
  feature: { name: string; level: number };
  /** Uses or points; undefined when unlimited. */
  count?: number;
  /** "HP pool", "points", "uses". */
  unit: 'uses' | 'points' | 'dice' | 'items' | 'HP pool';
  /** When it comes back. */
  recovery: string;
  /** A short extra ("d8", "free Hunter's Mark"). */
  note?: string;
  /** The first class listing the same uses: 2014's Channel Divinity from two classes is one feature, so the sheet lists it once. */
  sharedWith?: string;
  /** The next class level that raises the amount (count undefined = unlimited). */
  next?: { level: number; count?: number };
}

type Env = { level: number; mod: (a: Ability) => number; col: (id: string) => number | undefined };
interface Def {
  cls: string;
  name: string;
  /** The granting feature's name, when it differs from the resource's. */
  feature?: string;
  /** 2014 = PHB rules, 2024 = XPHB rules. */
  ed: '2014' | '2024' | 'both';
  min: number;
  unit: ClassResource['unit'];
  /** undefined = unlimited */
  count: (e: Env) => number | undefined;
  recovery: (e: Env) => string;
  note?: (e: Env) => string | undefined;
}

const LR = () => 'Long Rest';
const SR = () => 'Short or Long Rest';
/** 2024 pools that come back in full on a Long Rest and one at a time on a Short Rest. */
const LR1 = () => 'Long Rest; 1 back on a Short Rest';
const steps = (level: number, table: [number, number][]) => table.reduce((n, [lv, v]) => (level >= lv ? v : n), 0);

const DEFS: Def[] = [
  { cls: 'Artificer', name: 'Infused Items', feature: 'Infuse Item', ed: '2014', min: 2, unit: 'items', count: (e) => e.col('infused-items'), recovery: LR },
  { cls: 'Artificer', name: "Tinker's Magic", ed: '2024', min: 1, unit: 'uses', count: (e) => Math.max(1, e.mod('int')), recovery: LR },
  { cls: 'Artificer', name: 'Replicated Items', feature: 'Replicate Magic Item', ed: '2024', min: 2, unit: 'items', count: (e) => e.col('magic-items'), recovery: LR },
  { cls: 'Artificer', name: 'Flash of Genius', ed: '2014', min: 7, unit: 'uses', count: (e) => Math.max(1, e.mod('int')), recovery: LR },
  // Advanced Artifice (14th level): one back on a Short Rest; Soul of Artifice (20th): all of them, if you're attuned to a magic item.
  { cls: 'Artificer', name: 'Flash of Genius', ed: '2024', min: 7, unit: 'uses', count: (e) => Math.max(1, e.mod('int')), recovery: (e) => (e.level >= 14 ? LR1() : LR()), note: (e) => (e.level >= 20 ? 'all back on a Short Rest while attuned to a magic item' : undefined) },
  { cls: 'Artificer', name: 'Spell-Storing Item', ed: 'both', min: 11, unit: 'uses', count: (e) => Math.max(2, 2 * e.mod('int')), recovery: LR },
  { cls: 'Barbarian', name: 'Rage', ed: '2014', min: 1, unit: 'uses', count: (e) => (e.level >= 20 ? undefined : e.col('rages')), recovery: LR, note: (e) => `+${e.col('rage-damage') ?? 2} damage` },
  { cls: 'Barbarian', name: 'Rage', ed: '2024', min: 1, unit: 'uses', count: (e) => e.col('rages'), recovery: LR1, note: (e) => `+${e.col('rage-damage') ?? 2} damage` },
  {
    cls: 'Bard',
    name: 'Bardic Inspiration',
    ed: 'both',
    min: 1,
    unit: 'uses',
    count: (e) => Math.max(1, e.mod('cha')),
    recovery: (e) => (e.level >= 5 ? SR() : LR()),
    note: (e) => {
      const die = e.col('bardic-die');
      return die ? `d${die}` : `d${steps(e.level, [[1, 6], [5, 8], [10, 10], [15, 12]])}`;
    },
  },
  { cls: 'Cleric', name: 'Channel Divinity', ed: '2014', min: 2, unit: 'uses', count: (e) => steps(e.level, [[2, 1], [6, 2], [18, 3]]), recovery: SR },
  { cls: 'Cleric', name: 'Channel Divinity', ed: '2024', min: 2, unit: 'uses', count: (e) => e.col('channel-divinity'), recovery: LR1 },
  { cls: 'Druid', name: 'Wild Shape', ed: '2014', min: 2, unit: 'uses', count: (e) => (e.level >= 20 ? undefined : 2), recovery: SR },
  { cls: 'Druid', name: 'Wild Shape', ed: '2024', min: 2, unit: 'uses', count: (e) => e.col('wild-shape'), recovery: LR1 },
  { cls: 'Fighter', name: 'Second Wind', ed: '2014', min: 1, unit: 'uses', count: () => 1, recovery: SR, note: (e) => `1d10 + ${e.level} HP` },
  { cls: 'Fighter', name: 'Second Wind', ed: '2024', min: 1, unit: 'uses', count: (e) => e.col('second-wind'), recovery: LR1, note: (e) => `1d10 + ${e.level} HP` },
  { cls: 'Fighter', name: 'Action Surge', ed: 'both', min: 2, unit: 'uses', count: (e) => steps(e.level, [[2, 1], [17, 2]]), recovery: SR },
  { cls: 'Fighter', name: 'Indomitable', ed: 'both', min: 9, unit: 'uses', count: (e) => steps(e.level, [[9, 1], [13, 2], [17, 3]]), recovery: LR },
  { cls: 'Monk', name: 'Ki', ed: '2014', min: 2, unit: 'points', count: (e) => e.col('ki-points'), recovery: SR },
  { cls: 'Monk', name: 'Focus Points', feature: "Monk's Focus", ed: '2024', min: 2, unit: 'points', count: (e) => e.col('focus-points'), recovery: SR },
  { cls: 'Paladin', name: 'Lay on Hands', ed: 'both', min: 1, unit: 'HP pool', count: (e) => 5 * e.level, recovery: LR },
  { cls: 'Paladin', name: 'Divine Sense', ed: '2014', min: 1, unit: 'uses', count: (e) => Math.max(0, 1 + e.mod('cha')), recovery: LR },
  { cls: 'Paladin', name: 'Channel Divinity', ed: '2014', min: 3, unit: 'uses', count: () => 1, recovery: SR },
  { cls: 'Paladin', name: 'Channel Divinity', ed: '2024', min: 3, unit: 'uses', count: (e) => e.col('channel-divinity'), recovery: LR1 },
  { cls: 'Ranger', name: 'Favored Enemy', ed: '2024', min: 1, unit: 'uses', count: (e) => e.col('favored-enemy'), recovery: LR, note: () => "free Hunter's Mark" },
  { cls: 'Sorcerer', name: 'Sorcery Points', feature: 'Font of Magic', ed: 'both', min: 2, unit: 'points', count: (e) => e.col('sorcery-points'), recovery: LR },
  { cls: 'Sorcerer', name: 'Innate Sorcery', ed: '2024', min: 1, unit: 'uses', count: () => 2, recovery: LR },
  { cls: 'Wizard', name: 'Arcane Recovery', ed: 'both', min: 1, unit: 'uses', count: () => 1, recovery: LR, note: (e) => `regain slots totalling ${Math.ceil(e.level / 2)} level${e.level > 2 ? 's' : ''} on a Short Rest` },
];

/** Limited-use class features (Lay on Hands, Rage, Channel Divinity…) with their amounts at the character's levels. */
export function classResources(classes: ClassState[], mods: Record<Ability, number>): ClassResource[] {
  const out: ClassResource[] = [];
  for (const c of classes) {
    const ed = ({ PHB: '2014', TCE: '2014', XPHB: '2024', EFA: '2024' } as const)[String(c.cls.source) as 'PHB'];
    if (!ed) continue; // other books' classes have their own rules
    const envAt = (level: number): Env => ({ level, mod: (a) => mods[a] ?? 0, col: (id) => scaleFromClass(c.cls, id, level) });
    const env = envAt(c.level);
    for (const d of DEFS) {
      if (d.cls !== c.cls.name || (d.ed !== 'both' && d.ed !== ed) || c.level < d.min) continue;
      const count = d.count(env);
      let next: ClassResource['next'];
      for (let level = c.level + 1; level <= 20 && !next; level++) {
        const n = d.count(envAt(level));
        if (n !== count) next = { level, count: n };
      }
      out.push({
        name: d.name,
        cls: d.cls,
        level: c.level,
        feature: { name: d.feature ?? d.name, level: d.min },
        count,
        unit: d.unit,
        recovery: d.recovery(env),
        note: d.note?.(env),
        next,
      });
    }
  }
  // 2014: "If you already have the Channel Divinity feature and gain a level in a class that also grants the feature, you
  // don't gain an additional use of that feature." You have the most that either class gives.
  const channel = out.filter((r) => r.name === 'Channel Divinity' && r.recovery === SR());
  if (channel.length > 1) {
    const most = Math.max(...channel.map((r) => r.count ?? 0));
    for (const r of channel) {
      if (r !== channel[0]) r.sharedWith = channel[0].cls;
      r.count = most;
      r.note = `shared with your ${channel.filter((x) => x !== r).map((x) => x.cls).join(' and ')} levels`;
      if (r.next && (r.next.count ?? 0) <= most) r.next = undefined;
    }
  }
  return out;
}

/** The resource a feature gained at this class level grants (2014 Paladins get Channel Divinity from their oath, so the subclass's features count too). */
export const resourceFor = (list: ClassResource[], cls: string, level: number, feature: string): ClassResource | undefined =>
  list.find((r) => r.cls === cls && r.feature.level === level && r.feature.name === feature);

/** "HP pool", "uses", "use". */
export const resourceUnit = (r: Pick<ClassResource, 'count' | 'unit'>): string => (r.count === 1 ? (r.unit === 'dice' ? 'die' : r.unit.replace(/s$/, '')) : r.unit);

/** "25 HP pool", "3 uses", "Unlimited". */
export const resourceAmount = (r: Pick<ClassResource, 'count' | 'unit'>): string => (r.count === undefined ? 'Unlimited' : `${r.count} ${resourceUnit(r)}`);

/** One line for the sheet: "Lay on Hands: 25 HP pool (Long Rest)". */
export function resourceLine(r: Pick<ClassResource, 'name' | 'count' | 'unit' | 'recovery' | 'note'>): string {
  const extra = [r.note, r.count === undefined ? '' : r.recovery].filter(Boolean).join('; ');
  return `${r.name}: ${resourceAmount(r)}${extra ? ` (${extra})` : ''}`;
}
