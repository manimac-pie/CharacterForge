/* eslint-disable @typescript-eslint/no-explicit-any */
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import type { Any } from '../data/util';
import type { Character, InventoryItem } from '../model/character';
import type { ChoiceSpec, Option } from './types';
import { EQUIPMENT_TYPE_LABELS, itemOption, itemsForEquipmentType } from './universe';

/** `from`: the class or background that gives it. */
export type StartingItem = InventoryItem & { from: string };

/** What your class or your background gives. `name` is missing until you've chosen it. */
export interface GearPart {
  of: 'class' | 'background';
  name?: string;
  /** Homebrew books often list the equipment in words only: the book's own text, to pick from by hand. */
  text?: Any[];
  /** The book gives no equipment at all. */
  none?: boolean;
}

export interface StartingGear {
  items: StartingItem[];
  /** The class's part and the background's; only the class's when you take the 2014 starting gold, which replaces both. */
  parts: GearPart[];
  /** Copper pieces from starting equipment. */
  cp: number;
  /** The same coins, by the class or background that gives them. */
  cpFrom: { from: string; cp: number }[];
  /** Text descriptions (e.g. 2014 "goldAlternative") */
  notes: string[];
  /** 2014 starting-wealth dice when taking gold instead of equipment, e.g. { count: 4, faces: 4, mult: 10 }. */
  goldDice?: { count: number; faces: number; mult: number; text: string };
  /** Whether the class/background offer a gold option at all. */
  goldAvailable: boolean;
}

/** Parses "{@dice 4d4 × 10|...}" / "5d4 x 10" into dice parts. */
export function parseGoldDice(text: string): StartingGear['goldDice'] {
  const plain = stripTags(text);
  const m = /(\d+)d(\d+)\s*(?:[×x*]\s*(\d+))?/i.exec(plain);
  if (!m) return undefined;
  const mult = Number(m[3] ?? 1);
  return { count: Number(m[1]), faces: Number(m[2]), mult, text: `${m[1]}d${m[2]}${mult > 1 ? ` × ${mult}` : ''}` };
}

const isGoldOnly = (entries: any[]) => Array.isArray(entries) && entries.length > 0 && entries.every((e) => e && typeof e === 'object' && e.value !== undefined && Object.keys(e).length === 1);

/** Some homebrew books leave the structured equipment empty ("(a) nothing or (b) nothing") and only describe it. */
const filled = (groups: any[] | undefined): any[] | undefined => (Array.isArray(groups) && groups.some((g) => Object.values(g ?? {}).some((x) => Array.isArray(x) && x.length > 0)) ? groups : undefined);

type AddSpec = (spec: ChoiceSpec) => string[];

function itemName(view: DataView, ref: string): { name: string; ref?: string } {
  const it = view.findItem(ref);
  return it ? { name: it.name, ref: `${it.name}|${it.source}` } : { name: stripTags(ref.split('|')[0]) };
}

function describeEntry(view: DataView, e: any): string {
  if (typeof e === 'string') return itemName(view, e).name;
  if (e.item) return `${e.quantity && e.quantity > 1 ? `${e.quantity} × ` : ''}${e.displayName ?? itemName(view, e.item).name}`;
  if (e.equipmentType) return `${e.quantity && e.quantity > 1 ? `${e.quantity} × ` : ''}${EQUIPMENT_TYPE_LABELS[e.equipmentType] ?? e.equipmentType}`;
  if (e.special) return e.special;
  if (e.value !== undefined) return `${e.value / 100} GP`;
  return '?';
}

function processGroups(view: DataView, groups: any[] | undefined, idBase: string, from: string, addSpec: AddSpec, out: StartingGear, preferGold = false) {
  if (!Array.isArray(groups)) return;
  const section = `${from} starting equipment`;
  const cpBefore = out.cp;
  groups.forEach((group: Any, gi: number) => {
    const keys = Object.keys(group).filter((k) => k !== '_');
    const take: { key: string; entries: any[] }[] = [];
    if (group._) take.push({ key: '_', entries: group._ });
    const goldKey = keys.find((k) => isGoldOnly(group[k]));
    if (preferGold && goldKey) {
      take.push({ key: goldKey, entries: group[goldKey] });
    } else if (keys.length) {
      const opts: Option[] = keys.sort().map((k) => ({
        value: k,
        label: `(${k.toUpperCase()}) ${group[k].map((e: any) => describeEntry(view, e)).join(', ')}`,
      }));
      const sel = addSpec({ id: `${idBase}:${gi}`, step: 'equipment', section, label: 'Choose one', count: 1, kind: 'alt', options: opts })[0];
      if (sel && group[sel]) take.push({ key: sel, entries: group[sel] });
    }
    for (const { key, entries } of take) {
      entries.forEach((e: any, ei: number) => {
        if (typeof e === 'string') {
          out.items.push({ ...itemName(view, e), qty: 1, from });
        } else if (e.item) {
          const n = itemName(view, e.item);
          out.items.push({ name: e.displayName ?? n.name, ref: n.ref, qty: e.quantity ?? 1, from });
          if (e.containsValue) out.cp += e.containsValue;
        } else if (e.equipmentType) {
          const opts = itemsForEquipmentType(view, e.equipmentType).map(itemOption);
          const qty = e.quantity ?? 1;
          const picked = addSpec({
            id: `${idBase}:${gi}:${key}:${ei}`,
            step: 'equipment',
            section,
            label: `Choose ${EQUIPMENT_TYPE_LABELS[e.equipmentType] ?? e.equipmentType}${qty > 1 ? ` (×${qty})` : ''}`,
            count: 1,
            kind: 'item',
            options: opts,
          })[0];
          if (picked) out.items.push({ ...itemName(view, picked), qty, from });
          else out.items.push({ name: EQUIPMENT_TYPE_LABELS[e.equipmentType] ?? e.equipmentType, qty, from });
        } else if (e.special) {
          out.items.push({ name: e.special, qty: e.quantity ?? 1, from });
          if (e.containsValue) out.cp += e.containsValue;
        } else if (e.value !== undefined) {
          out.cp += e.value;
        }
      });
    }
  });
  if (out.cp > cpBefore) out.cpFrom.push({ from, cp: out.cp - cpBefore });
}

/** The "Equipment" paragraph in a background's text. */
function equipmentText(entries: any): any[] | undefined {
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || typeof e !== 'object') continue;
    if (/^(starting )?equipment\b/i.test(e.name ?? '')) return e.entries ?? (e.entry ? [e.entry] : undefined);
    const inside = equipmentText(e.entries) ?? equipmentText(e.items);
    if (inside) return inside;
  }
  return undefined;
}

function gearPart(of: GearPart['of'], entity: Any | undefined, hasData: boolean, text: Any[] | undefined): GearPart {
  if (!entity || hasData) return { of, name: entity?.name };
  return text?.length ? { of, name: entity.name, text } : { of, name: entity.name, none: true };
}

export function equipmentChoices(view: DataView, char: Character, firstCls: Any | undefined, bg: Any | undefined, addSpec: AddSpec): StartingGear {
  const out: StartingGear = { items: [], cp: 0, cpFrom: [], notes: [], goldAvailable: false, parts: [] };
  const se = firstCls?.startingEquipment;
  const clsGear = filled(se?.defaultData);
  const bgGear = filled(bg?.startingEquipment);
  const wantsGold = char.settings.startingGear === 'gold';
  const hasGoldOption = (groups: any[] | undefined) => (groups ?? []).some((g: Any) => Object.keys(g).some((k) => k !== '_' && isGoldOnly(g[k])));
  out.goldAvailable = !!se?.goldAlternative || hasGoldOption(clsGear) || hasGoldOption(bgGear);

  // 2014 rules: starting wealth by class replaces both class and background equipment.
  if (wantsGold && se?.goldAlternative) {
    out.goldDice = parseGoldDice(se.goldAlternative);
    out.parts = [{ of: 'class', name: firstCls!.name }];
    out.notes.push(`Instead of equipment you start with ${out.goldDice?.text ?? stripTags(se.goldAlternative)} GP (${firstCls!.name}). Roll it here, or open your coins below and type the amount.`);
    return out;
  }
  out.parts = [
    gearPart('class', firstCls, !!clsGear, se?.default?.length ? [{ type: 'list', items: se.default }] : undefined),
    gearPart('background', bg, !!bgGear, equipmentText(bg?.entries)),
  ];
  // 2024 rules: each package has a gold-only option; take it automatically.
  if (clsGear) processGroups(view, clsGear, 'equip:class', firstCls!.name, addSpec, out, wantsGold);
  if (bg && bgGear) processGroups(view, bgGear, 'equip:bg', bg.name, addSpec, out, wantsGold);
  return out;
}
