/* eslint-disable @typescript-eslint/no-explicit-any */
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import type { Any } from '../data/util';
import type { Character, InventoryItem } from '../model/character';
import type { ChoiceSpec, Option } from './types';
import { EQUIPMENT_TYPE_LABELS, itemOption, itemsForEquipmentType } from './universe';

export interface StartingGear {
  items: InventoryItem[];
  /** Copper pieces from starting equipment. */
  cp: number;
  /** Text descriptions (e.g. 2014 "goldAlternative") */
  notes: string[];
}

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

function processGroups(view: DataView, groups: any[] | undefined, idBase: string, section: string, addSpec: AddSpec, out: StartingGear) {
  if (!Array.isArray(groups)) return;
  groups.forEach((group: Any, gi: number) => {
    const keys = Object.keys(group).filter((k) => k !== '_');
    const take: { key: string; entries: any[] }[] = [];
    if (group._) take.push({ key: '_', entries: group._ });
    if (keys.length) {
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
          out.items.push({ ...itemName(view, e), qty: 1 });
        } else if (e.item) {
          const n = itemName(view, e.item);
          out.items.push({ name: e.displayName ?? n.name, ref: n.ref, qty: e.quantity ?? 1 });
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
          if (picked) out.items.push({ ...itemName(view, picked), qty });
          else out.items.push({ name: EQUIPMENT_TYPE_LABELS[e.equipmentType] ?? e.equipmentType, qty });
        } else if (e.special) {
          out.items.push({ name: e.special, qty: e.quantity ?? 1 });
          if (e.containsValue) out.cp += e.containsValue;
        } else if (e.value !== undefined) {
          out.cp += e.value;
        }
      });
    }
  });
}

export function equipmentChoices(view: DataView, char: Character, firstCls: Any | undefined, bg: Any | undefined, addSpec: AddSpec): StartingGear {
  const out: StartingGear = { items: [], cp: 0, notes: [] };
  const se = firstCls?.startingEquipment;
  if (se) {
    const useGold = char.settings.startingGear === 'gold' && se.goldAlternative;
    if (useGold) out.notes.push(`${firstCls!.name} starting gold: ${stripTags(se.goldAlternative)}. Enter it under Coins.`);
    else processGroups(view, se.defaultData, 'equip:class', `${firstCls!.name} starting equipment`, addSpec, out);
  }
  if (bg?.startingEquipment) processGroups(view, bg.startingEquipment, 'equip:bg', `${bg.name} starting equipment`, addSpec, out);
  return out;
}
