/** Weapons described the way the book's stat lines and boxes do. */
import { type Any, titleCase } from './util';

export const PROP: Record<string, string> = { F: 'Finesse', L: 'Light', H: 'Heavy', '2H': 'Two-Handed', R: 'Reach', V: 'Versatile', T: 'Thrown', A: 'Ammunition', LD: 'Loading', AF: 'Ammunition', RLD: 'Reload', S: 'Special' };
export const DMG: Record<string, string> = { A: 'Acid', B: 'Bludgeoning', C: 'Cold', F: 'Fire', O: 'Force', L: 'Lightning', N: 'Necrotic', P: 'Piercing', I: 'Poison', Y: 'Psychic', R: 'Radiant', S: 'Slashing', T: 'Thunder' };
const code = (x: Any) => String(typeof x === 'string' ? x : x?.uid ?? '').split('|')[0];

/** "Simple Melee Weapon · 1d6 Psychic · Finesse, Thrown (60/120) · 2 lb." */
export function weaponLine(e: Any): string {
  const props = (e.property ?? []).map((x: Any) => {
    const n = PROP[code(x)] ?? code(x);
    return n === 'Versatile' && e.dmg2 ? `Versatile (${e.dmg2})` : (n === 'Thrown' || n === 'Ammunition') && e.range ? `${n} (${e.range})` : n;
  });
  return [
    `${titleCase(e.weaponCategory ?? '')} ${String(e.type ?? '').startsWith('R') ? 'Ranged' : 'Melee'} Weapon`.trim(),
    e.dmg1 && `${e.dmg1} ${DMG[e.dmgType] ?? e.dmgType ?? ''}`.trim(),
    props.join(', '),
    e.weight && `${e.weight} lb.`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A weapon's mastery properties as book text, with any note the weapon adds ("it doesn't count against…"). */
export function masteryEntries(e: Any, masteries: Any[], prefSource: string): Any[] {
  return (e.mastery ?? []).map((m: Any) => {
    const name = code(m);
    const hits = masteries.filter((x) => x.name === name);
    const rule = hits.find((x) => x.source === prefSource) ?? hits[0];
    const note = typeof m === 'object' && m?.note ? [`${m.note[0].toUpperCase()}${m.note.slice(1)}.`] : [];
    return { type: 'entries', name: `Mastery: ${name}`, entries: [...note, ...(rule?.entries ?? [])] };
  });
}

/**
 * Book text can show an item's stat block in a box (Soulknife's Psychic Blade). Turn those into plain text
 * in a box, so every place that shows the text (app, PDF, pocket booklet) shows the item's traits.
 */
export function expandItemStatblocks(entries: Any, findItem: (name: string, source: string) => Any | undefined, masteries: Any[]): Any {
  if (Array.isArray(entries)) return entries.map((x) => expandItemStatblocks(x, findItem, masteries));
  if (!entries || typeof entries !== 'object') return entries;
  if (entries.type === 'statblock' && entries.tag === 'item') {
    const it = findItem(entries.name, entries.source ?? 'PHB');
    if (!it) return entries;
    const line = it.weaponCategory ? [weaponLine(it)] : [];
    return { type: 'inset', name: it.name, entries: [...line, ...masteryEntries(it, masteries, it.source), ...(it.entries ?? [])] };
  }
  if (!Array.isArray(entries.entries) && !Array.isArray(entries.items)) return entries;
  return {
    ...entries,
    ...(Array.isArray(entries.entries) ? { entries: expandItemStatblocks(entries.entries, findItem, masteries) } : {}),
    ...(Array.isArray(entries.items) ? { items: expandItemStatblocks(entries.items, findItem, masteries) } : {}),
  };
}
