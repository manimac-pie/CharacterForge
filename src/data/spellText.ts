/** A spell's facts, worded the way its Player's Handbook prints them (2014 and 2024 differ). */
import { stripTags } from './tags';
import { type Any, ordinal } from './util';

export const SPELL_SCHOOLS: Record<string, string> = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const singular = (unit: string) => (unit === 'feet' ? 'foot' : unit.replace(/s$/, ''));
/** Reprinted for the 2024 rules ("Level 1 Evocation") rather than 2014 ("1st-level evocation"). */
const modern = (s: Any) => s.edition === 'one' || s.source === 'XPHB';

export const isConcentration = (s: Any): boolean => (s.duration ?? []).some((d: Any) => d.concentration);
export const isRitual = (s: Any): boolean => !!s.meta?.ritual;

/** "Level 1 Enchantment (Cleric, Paladin)" · "1st-level divination (ritual)" */
export function spellTypeLine(s: Any, classes: string[] = []): string {
  const school = SPELL_SCHOOLS[s.school] ?? s.school ?? '';
  if (modern(s)) return `${s.level === 0 ? `${school} Cantrip` : `Level ${s.level} ${school}`}${classes.length ? ` (${classes.join(', ')})` : ''}`;
  return `${s.level === 0 ? `${school} cantrip` : `${ordinal(s.level)}-level ${school.toLowerCase()}`}${isRitual(s) ? ' (ritual)' : ''}`;
}

const ACTIONS: Record<string, string> = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction' };

/** The whole line, still with its {@links}: "Reaction, which you take when…" */
export function spellCastingTime(s: Any): string {
  const parts = (s.time ?? []).map((t: Any) => {
    const act = ACTIONS[t.unit];
    const base = act ? (modern(s) ? act : `${t.number} ${act.toLowerCase()}`) : plural(t.number, t.unit);
    return `${base}${t.note ? ` (${t.note})` : ''}${t.condition ? `, ${t.condition}` : ''}`;
  });
  if (modern(s) && isRitual(s)) parts.push('Ritual');
  return parts.join(' or ');
}

export function spellRangeText(s: Any, short = false): string {
  const r = s.range ?? {};
  const d = r.distance ?? {};
  if (r.type === 'special') return 'Special';
  if (r.type === 'point') {
    if (d.amount === undefined) return cap(d.type ?? '');
    return short && d.type === 'feet' ? `${d.amount} ft` : `${d.amount} ${d.amount === 1 ? singular(d.type) : d.type}`;
  }
  if (d.amount === undefined) return cap(r.type ?? '');
  if (short) return `Self (${d.amount}-${d.type === 'feet' ? 'ft' : singular(d.type)} ${r.type})`;
  const shape = modern(s) ? cap(r.type) : r.type === 'sphere' || r.type === 'hemisphere' ? `radius ${r.type}` : r.type;
  return `Self (${d.amount}-${singular(d.type)}${shape.startsWith('radius ') ? '-' : ' '}${shape})`;
}

export function spellComponentsText(s: Any): string {
  const c = s.components ?? {};
  const m = typeof c.m === 'string' ? c.m : c.m?.text;
  return [c.v && 'V', c.s && 'S', c.m && (m ? `M (${stripTags(m)})` : 'M'), c.r && 'R'].filter(Boolean).join(', ');
}

export function spellDurationText(s: Any): string {
  return (s.duration ?? [])
    .map((d: Any) => {
      if (d.type === 'instant') return 'Instantaneous';
      if (d.type === 'permanent') return d.ends?.includes('trigger') ? 'Until dispelled or triggered' : 'Until dispelled';
      if (d.type !== 'timed') return 'Special';
      const time = plural(d.duration.amount, d.duration.type);
      return d.concentration ? `Concentration, up to ${time}` : d.duration.upTo ? `Up to ${time}` : time;
    })
    .join(' or ');
}

/** For a row in a list: "Bonus Action · 60 ft" */
export function spellShortLine(s: Any): string {
  const t = s.time?.[0];
  const time = t ? (ACTIONS[t.unit] ?? plural(t.number, t.unit)) : '';
  return [time, spellRangeText(s, true)].filter(Boolean).join(' · ');
}
