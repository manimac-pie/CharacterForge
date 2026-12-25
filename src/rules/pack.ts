import type { InventoryItem } from '../model/character';
import type { StartingItem } from './equipment';

/** One line of the packing list: starting equipment and what the player added, together. */
export interface PackRow {
  key: string;
  name: string;
  ref?: string;
  qty: number;
  /** How many are starting equipment. Those come and go with the starting choices, not here. */
  start: number;
  /** The class and background they come from. */
  from: string[];
  /** The added items' place in the character's list, if there are any. */
  at?: number;
  /** An item the player made up. */
  own?: InventoryItem;
}

const lc = (s?: string) => (s ?? '').toLowerCase();

export function packRows(start: StartingItem[], extra: InventoryItem[]): PackRow[] {
  const rows: PackRow[] = [];
  const find = (i: InventoryItem) => rows.find((r) => !r.own && r.ref && lc(r.ref) === lc(i.ref) && lc(r.name) === lc(i.name));
  for (const i of start) {
    const same = find(i);
    if (same) {
      same.qty += i.qty;
      same.start += i.qty;
      if (!same.from.includes(i.from)) same.from.push(i.from);
    } else rows.push({ key: `start:${rows.length}:${lc(i.name)}`, name: i.name.charAt(0).toUpperCase() + i.name.slice(1), ref: i.ref, qty: i.qty, start: i.qty, from: [i.from] });
  }
  extra.forEach((i, at) => {
    const same = find(i);
    if (same && same.at === undefined) {
      same.qty += i.qty;
      same.at = at;
    } else rows.push({ key: i.ref ? `extra:${lc(i.ref)}:${same ? at : ''}` : `own:${at}`, name: i.name, ref: i.ref, qty: i.qty, start: 0, from: [], at, own: i.ref ? undefined : i });
  });
  return rows;
}
