/** A feat's text with its ability score increase, which the data keeps apart from the rest (the way 5etools puts it back). */
import { ABILITY_NAMES, type Ability, type Any } from './util';

const names = (list: string[]) => list.map((a) => ABILITY_NAMES[a as Ability] ?? a).join(', ').replace(/, ([^,]*)$/, list.length > 2 ? ', or $1' : ' or $1');

/** "Increase your Strength or Dexterity score by 1, to a maximum of 20." */
function increaseText(a: Any): string {
  const max = a.max ?? 20;
  if (!a.choose)
    return Object.entries(a)
      .filter(([k]) => k in ABILITY_NAMES)
      .map(([k, n]) => `Increase your ${names([k])} score by ${n}, to a maximum of ${max}.`)
      .join(' ');
  const { from = [], amount = 1, entry } = a.choose;
  if (entry) return entry;
  if (!from.length || from.length === 6) return `Increase one ability score of your choice by ${amount}, to a maximum of ${max}.`;
  return `Increase your ${names(from)} score by ${amount}, to a maximum of ${max}.`;
}

export function featEntries(feat: Any): any[] {
  const entries: any[] = feat.entries ?? [];
  // `hidden`: the text already says it.
  const text = ((feat.ability ?? []) as Any[]).filter((a) => !a.hidden).map(increaseText).filter(Boolean).join(' Or: ');
  if (!text || /increase[^.]*\bscores?\b/i.test(JSON.stringify(entries))) return entries;
  const at = entries.findIndex((e) => e?.type === 'list');
  const named = { type: 'entries', name: 'Ability Score Increase', entries: [text] };
  // 2024: the first of its named benefits. 2014: the first point of the list.
  const first = entries.findIndex((e) => e?.type === 'entries' && e.name);
  if (first >= 0 && (at < 0 || first < at)) return [...entries.slice(0, first), named, ...entries.slice(first)];
  if (at < 0) return [...entries, text];
  const list = entries[at];
  const items = list.items?.length && list.items.every((i: any) => i?.type === 'item') ? [{ type: 'item', name: 'Ability Score Increase.', entries: [text] }, ...list.items] : [text, ...(list.items ?? [])];
  return [...entries.slice(0, at), { ...list, items }, ...entries.slice(at + 1)];
}
