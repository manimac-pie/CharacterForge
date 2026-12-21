/* eslint-disable @typescript-eslint/no-explicit-any */
/** Items the user makes up. Weapons and armor become items like the books' own, so AC and attacks work the same way. */
import type { CustomItem, InventoryItem } from '../model/character';
import { itemAc, itemDamage, itemPropsLong } from './itemCatalog';
import { DMG, PROP } from './itemText';
import type { Any } from './util';

export const CUSTOM_KINDS: { value: CustomItem['kind']; label: string }[] = [
  { value: 'gear', label: 'Gear' },
  { value: 'weapon', label: 'Weapon' },
  { value: 'armor', label: 'Armor' },
  { value: 'shield', label: 'Shield' },
];
export const CUSTOM_PROPS = ['F', 'L', 'H', '2H', 'R', 'V', 'T', 'A', 'LD'];
export const ARMOR_TYPES: { value: NonNullable<CustomItem['armor']>; label: string }[] = [
  { value: 'LA', label: 'Light' },
  { value: 'MA', label: 'Medium' },
  { value: 'HA', label: 'Heavy' },
];

/** Does this weapon have a range to fill in? */
export const hasRange = (c: CustomItem): boolean => !!c.ranged || !!c.props?.some((p) => p === 'T' || p === 'A');

/** Only the parts that belong to its kind, with anything unusable left out. Reads saved files too, so it trusts nothing. */
export function cleanCustom(raw: any): CustomItem | undefined {
  const kind = CUSTOM_KINDS.find((k) => k.value === raw?.kind)?.value;
  if (!kind) return undefined;
  const str = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : undefined);
  const out: CustomItem = { kind, text: str(raw.text) };
  if (kind === 'weapon') {
    out.category = raw.category === 'martial' ? 'martial' : 'simple';
    out.ranged = raw.ranged === true;
    out.dmg = str(raw.dmg);
    out.dmgType = typeof raw.dmgType === 'string' && Object.hasOwn(DMG, raw.dmgType) ? raw.dmgType : 'S';
    out.props = Array.isArray(raw.props) ? CUSTOM_PROPS.filter((p) => raw.props.includes(p)) : [];
    out.dmg2 = out.props.includes('V') ? str(raw.dmg2) : undefined;
    out.range = hasRange(out) ? str(raw.range) : undefined;
    out.bonus = num(raw.bonus) || undefined;
  } else if (kind === 'armor') {
    out.armor = ARMOR_TYPES.find((a) => a.value === raw.armor)?.value ?? 'LA';
    out.ac = num(raw.ac) ?? 11;
  } else if (kind === 'shield') out.ac = num(raw.ac) ?? 2;
  return out;
}

/** The item in the shape the books' items have. Plain gear has no numbers, so there's nothing to make. */
export function customEntity(it: InventoryItem): Any | undefined {
  const c = it.custom;
  if (!c || c.kind === 'gear') return undefined;
  const base = { name: it.name, source: 'Custom' };
  if (c.kind === 'armor') return { ...base, type: c.armor, ac: c.ac };
  if (c.kind === 'shield') return { ...base, type: 'S', ac: c.ac };
  return { ...base, type: c.ranged ? 'R' : 'M', weaponCategory: c.category, dmg1: c.dmg, dmg2: c.dmg2, dmgType: c.dmgType, property: c.props, range: c.range, bonusWeapon: c.bonus };
}

/** Its numbers on one line: "+1 · 1d8 Slashing · Finesse, Thrown (20/60)", "Medium armor · AC 14 + Dex modifier (max 2)". */
export function customLine(it: InventoryItem): string {
  const c = it.custom;
  const e = customEntity(it);
  if (!c || !e) return '';
  if (c.kind === 'armor') return `${ARMOR_TYPES.find((a) => a.value === c.armor)?.label} armor · AC ${itemAc(e)}`;
  if (c.kind === 'shield') return `Shield · ${itemAc(e)} AC`;
  const props = itemPropsLong(e);
  const shown = c.props?.some((p) => p === 'T' || p === 'A');
  return [c.bonus && `${c.bonus > 0 ? '+' : '−'}${Math.abs(c.bonus)}`, itemDamage(e), props, !shown && c.range && `Range ${c.range}`].filter(Boolean).join(' · ');
}

export const propName = (code: string): string => PROP[code];
