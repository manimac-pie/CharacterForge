/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DataView } from '../data/view';
import { type Any, SKILL_NAMES, refOf, titleCase, uniq } from '../data/util';
import type { Option } from './types';

/** An item's type without its book: "AT|XPHB" is "AT", artisan's tools. */
export const baseType = (t?: string) => (t || '').split('|')[0];

function uniqByName(list: Any[], preferSource?: string): Any[] {
  const m = new Map<string, Any>();
  for (const e of list) {
    const k = e.name.toLowerCase();
    const prev = m.get(k);
    if (!prev || (preferSource && e.source === preferSource)) m.set(k, e);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function preferredSource(view: DataView): string {
  return view.settings.edition === '2024' ? 'XPHB' : 'PHB';
}

/** The names of the tools in the books that are turned on, without older versions of a reprinted one (2014's Playing Card Set). */
export function toolsOfType(view: DataView, types: string[]): string[] {
  const items = view.data.items.filter((i) => types.includes(baseType(i.type)) && view.allowed(i));
  return uniq(items.map((i) => i.name.toLowerCase())).sort();
}

export function skillOptions(from: string[] = SKILL_NAMES): Option[] {
  return from.map((s) => ({ value: s, label: titleCase(s) }));
}

export function languageNames(view: DataView, which: 'standard' | 'exotic' | 'any' = 'any'): string[] {
  const langs = view.languages.length ? view.languages : view.data.languages;
  const filtered = langs.filter((l) => {
    if (which === 'any') return l.type !== 'secret';
    return (l.type || 'standard') === which;
  });
  return uniq(filtered.map((l) => l.name)).sort();
}

export function stringOptions(list: string[]): Option[] {
  return list.map((s) => ({ value: s, label: titleCase(s) }));
}

/** Items selectable for a 5etools `equipmentType` placeholder. */
export function itemsForEquipmentType(view: DataView, type: string): Any[] {
  const items = view.items.length ? view.items : view.data.items;
  const isWeapon = (i: Any) => !!i.weaponCategory && !i.age && !i.firearm;
  const melee = (i: Any) => baseType(i.type) === 'M';
  const ranged = (i: Any) => baseType(i.type) === 'R';
  const pred: Record<string, (i: Any) => boolean> = {
    weaponSimple: (i) => isWeapon(i) && i.weaponCategory === 'simple',
    weaponSimpleMelee: (i) => isWeapon(i) && i.weaponCategory === 'simple' && melee(i),
    weaponSimpleRanged: (i) => isWeapon(i) && i.weaponCategory === 'simple' && ranged(i),
    weaponMartial: (i) => isWeapon(i) && i.weaponCategory === 'martial',
    weaponMartialMelee: (i) => isWeapon(i) && i.weaponCategory === 'martial' && melee(i),
    weaponMartialRanged: (i) => isWeapon(i) && i.weaponCategory === 'martial' && ranged(i),
    focusSpellcastingArcane: (i) => i.scfType === 'arcane',
    focusSpellcastingHoly: (i) => i.scfType === 'holy',
    focusSpellcastingDruidic: (i) => i.scfType === 'druid',
    instrumentMusical: (i) => baseType(i.type) === 'INS',
    setGaming: (i) => baseType(i.type) === 'GS',
    toolArtisan: (i) => baseType(i.type) === 'AT',
  };
  const p = pred[type];
  if (!p) return [];
  return uniqByName(items.filter(p), preferredSource(view));
}

export function itemOption(i: Any): Option {
  return { value: refOf(i), label: i.name, entity: i };
}

export const EQUIPMENT_TYPE_LABELS: Record<string, string> = {
  weaponSimple: 'a simple weapon',
  weaponSimpleMelee: 'a simple melee weapon',
  weaponSimpleRanged: 'a simple ranged weapon',
  weaponMartial: 'a martial weapon',
  weaponMartialMelee: 'a martial melee weapon',
  weaponMartialRanged: 'a martial ranged weapon',
  focusSpellcastingArcane: 'an arcane focus',
  focusSpellcastingHoly: 'a holy symbol',
  focusSpellcastingDruidic: 'a druidic focus',
  instrumentMusical: 'a musical instrument',
  setGaming: 'a gaming set',
  toolArtisan: "artisan's tools",
};

export function anyToolUniverse(view: DataView, key: string): string[] | undefined {
  switch (key) {
    case 'anyArtisansTool':
      return toolsOfType(view, ['AT']);
    case 'anyMusicalInstrument':
      return toolsOfType(view, ['INS']);
    case 'anyGamingSet':
      return toolsOfType(view, ['GS']);
    case 'anyTool':
    case 'any':
      return toolsOfType(view, ['AT', 'INS', 'GS', 'T']);
    default:
      return undefined;
  }
}

export function isAny(v: any): boolean {
  return v !== undefined && v !== null && v !== false;
}
