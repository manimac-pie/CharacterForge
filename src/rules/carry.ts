/* eslint-disable @typescript-eslint/no-explicit-any */
/** How much you can carry, and how much you do. */
import { stripTags } from '../data/tags';
import type { Any } from '../data/util';
import type { FeatureEntry } from './types';

export interface Carry {
  /** Pounds of everything in the pack that has a weight, coins included. */
  weight: number;
  capacity: number;
  /** The most you can push, drag or lift. */
  max: number;
  /** Items of the user's own, which have no weight to count. */
  unknown: number;
}

const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
const TIMES = [0.5, 1, 1, 2, 4, 8];
/** Mounts, vehicles and ships: they carry you. */
const NOT_CARRIED = new Set(['MNT', 'VEH', 'SHP', 'AIR', 'SPC']);

export function carrying(o: { str: number; size: string; features: FeatureEntry[]; items: { qty: number; item?: Any; own: boolean }[]; coins: Record<string, number> }): Carry {
  const texts = o.features.map((f) => stripTags(JSON.stringify(f.entries ?? '')));
  // Powerful Build: "You count as one size larger when determining your carrying capacity".
  const bigger = texts.some((t) => /you (?:also )?count as one size larger when determining your carrying (?:capacity|weight)/i.test(t)) ? 1 : 0;
  // The Totem Warrior's bear: "Your carrying capacity (including maximum load and maximum lift) is doubled".
  const doubled = texts.some((t) => /your carrying capacity[^.]* is doubled/i.test(t)) ? 2 : 1;
  const at = SIZES.indexOf(o.size);
  const capacity = Math.floor(o.str * 15 * TIMES[Math.min(SIZES.length - 1, (at < 0 ? 2 : at) + bigger)] * doubled);
  let weight = Object.values(o.coins).reduce((a, b) => a + b, 0) / 50;
  let unknown = 0;
  for (const { qty, item, own } of o.items) {
    if (own || !item) unknown += qty;
    else if (!NOT_CARRIED.has(String(item.type ?? '').split('|')[0])) weight += (Number(item.weight) || 0) * qty;
  }
  return { weight: Math.round(weight * 10) / 10, capacity, max: capacity * 2, unknown };
}

/** "82.5 lb" */
export const pounds = (n: number): string => `${n.toLocaleString('en-US')} lb`;

/** "82 lb of 210 lb (push, drag or lift 420 lb)" */
export const carryLine = (c: Carry): string => `${pounds(c.weight)} of ${pounds(c.capacity)}${c.unknown ? ', not counting your own items' : ''} (push, drag or lift ${pounds(c.max)})`;
