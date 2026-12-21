/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Magic items. Most are written out in full; "+1 Weapon", "Flame Tongue" or "Armor of Fire Resistance" are
 * variants: rules that turn an ordinary item into a magic one ("+1 Longsword").
 */
import { DMG } from './itemText';
import { type Any, clone, refOf, titleCase } from './util';

const code = (t: any) => String(t ?? '').split('|')[0];

/** Is this an ordinary item, rather than a magic one? */
export const isMundane = (i: Any): boolean => !i.rarity || i.rarity === 'none';

/** The base item with a variant's name: "+1 " + "Longsword", "Longsword" + " of Sharpness". */
export function variantName(v: Any, base: Any): string {
  const x = v.inherits ?? {};
  const name = x.nameRemove ? String(base.name).replace(new RegExp(x.nameRemove.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '') : base.name;
  return `${x.namePrefix ?? ''}${name}${x.nameSuffix ?? ''}`;
}

/** Can this variant be made from this item? A requirement's book is ignored, so 2014 variants work with 2024 weapons. */
export function variantFits(v: Any, base: Any): boolean {
  const has = (k: string, want: any): boolean => {
    if (k === 'source') return true;
    const own = base[k];
    const same = (a: any, b: any) => (typeof a === 'string' && typeof b === 'string' ? code(a).toLowerCase() === code(b).toLowerCase() : a === b);
    const wants = Array.isArray(want) ? want : [want];
    return wants.some((w) => (Array.isArray(own) ? own.some((o) => same(typeof o === 'string' ? o : o?.uid, w)) : same(own, w)));
  };
  if (!isMundane(base) || base.packContents) return false;
  if (!(v.requires ?? []).some((r: Any) => Object.entries(r).every(([k, want]) => has(k, want)))) return false;
  return !Object.entries(v.excludes ?? {}).some(([k, want]) => has(k, want));
}

/** The magic item a variant makes from an ordinary one. */
export function makeVariant(v: Any, base: Any): Any {
  const { namePrefix: _p, nameSuffix: _s, nameRemove: _r, ...rest } = v.inherits;
  const own = clone(base);
  for (const k of ['value', 'reprintedAs', 'srd', 'srd52', 'basicRules', 'basicRules2024', 'edition', 'referenceSources', 'hasFluffImages', 'entries']) delete own[k];
  const out: Any = { ...own, ...rest, name: variantName(v, base), _variant: refOf(v), _base: refOf(base) };
  out.entries = fillItemText(rest.entries ?? [], { ...out, baseName: base.name }, []);
  return out;
}

function fillString(s: string, item: Any): string {
  const list = (v: any) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.special ?? '')).filter(Boolean).join(', ') : String(v ?? ''));
  return s
    .replace(/\{\{(?:\w+ )?item\.(\w+)\}\}/g, (_m, k: string) => list(item[k]))
    .replace(/\{=(\w+)(?:\/(\w+))?\}/g, (_m, k: string, mods = '') => {
      let v = k === 'dmgType' ? (DMG[item.dmgType] ?? '').toLowerCase() : list(item[k]);
      for (const m of mods as string) {
        if (m === 'l') v = v.toLowerCase();
        else if (m === 't') v = titleCase(v);
        else if (m === 'a') v = /^[aeiou]/i.test(v) ? 'an' : 'a';
      }
      return v;
    });
}

/** Item text can hold blanks ("a {=bonusAc} bonus to AC") and shared paragraphs ("{#itemEntry Ioun Stone|XDMG}"). */
export function fillItemText(entries: any, item: Any, shared: Any[]): any {
  if (typeof entries === 'string') return fillString(entries, item);
  if (Array.isArray(entries))
    return entries.flatMap((e) => {
      const m = typeof e === 'string' && /^\{#itemEntry ([^|}]+)(?:\|([^}]+))?\}$/.exec(e);
      if (!m) return [fillItemText(e, item, shared)];
      const src = (m[2] ?? 'DMG').toLowerCase();
      const t = shared.find((x) => x.name.toLowerCase() === m[1].toLowerCase() && x.source.toLowerCase() === src);
      return t ? fillItemText(t.entriesTemplate, item, shared) : [];
    });
  if (entries && typeof entries === 'object') return Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, fillItemText(v, item, shared)]));
  return entries;
}

/** Fills the text of an item only when there's something to fill. */
export function withItemText(i: Any, shared: Any[]): Any {
  if (!i.entries || !/\{#itemEntry|\{=|\{\{/.test(JSON.stringify(i.entries))) return i;
  return { ...i, entries: fillItemText(i.entries, i, shared) };
}
