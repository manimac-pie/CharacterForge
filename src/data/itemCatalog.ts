/* eslint-disable @typescript-eslint/no-explicit-any */
/** The item menu: every item sorted into categories and kinds, with the filters each category has. */
import { DMG, PROP } from './itemText';
import { isMundane } from './magicItems';
import { type Any, lcKey, refOf, titleCase } from './util';
import type { DataView } from './view';

export const ITEM_CATEGORIES = ['All', 'Weapons', 'Armor', 'Gear', 'Tools', 'Mounts & vehicles', 'Magic items'] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/** Kinds in the order they're listed. */
const KINDS = [
  ...['Simple Melee Weapons', 'Simple Ranged Weapons', 'Martial Melee Weapons', 'Martial Ranged Weapons', 'Modern & Futuristic Weapons', 'Other Weapons'],
  ...['Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields'],
  ...['Equipment Packs', 'Adventuring Gear', 'Ammunition', 'Spellcasting Focuses', 'Food and Drink', 'Poisons', 'Explosives', 'Trade Goods', 'Gemstones', 'Art Objects'],
  ...['Artisan’s Tools', 'Other Tools', 'Musical Instruments', 'Gaming Sets'],
  ...['Mounts', 'Tack and Harness', 'Land Vehicles', 'Ships and Airships'],
  ...['Magic Weapons', 'Magic Armor', 'Magic Ammunition', 'Potions', 'Rings', 'Rods', 'Scrolls', 'Staffs', 'Wands', 'Wondrous Items'],
];

const GEAR: Record<string, string> = { A: 'Ammunition', AF: 'Ammunition', SCF: 'Spellcasting Focuses', FD: 'Food and Drink', EXP: 'Explosives', TG: 'Trade Goods', TB: 'Trade Goods', $: 'Trade Goods', $G: 'Gemstones', $A: 'Art Objects' };
const ARMOR: Record<string, string> = { LA: 'Light Armor', MA: 'Medium Armor', HA: 'Heavy Armor', S: 'Shields' };
const TOOLS: Record<string, string> = { AT: 'Artisan’s Tools', INS: 'Musical Instruments', GS: 'Gaming Sets', T: 'Other Tools' };
const RIDES: Record<string, string> = { MNT: 'Mounts', TAH: 'Tack and Harness', VEH: 'Land Vehicles', SHP: 'Ships and Airships', AIR: 'Ships and Airships', SPC: 'Ships and Airships' };
const MAGIC: Record<string, string> = { ...{ LA: 'Magic Armor', MA: 'Magic Armor', HA: 'Magic Armor', S: 'Magic Armor' }, ...{ A: 'Magic Ammunition', AF: 'Magic Ammunition', P: 'Potions', RG: 'Rings', RD: 'Rods', SC: 'Scrolls', WD: 'Wands' } };
const RARITIES = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies', 'Unknown', 'Unknown (Magic)'];

const code = (t: any) => String((typeof t === 'string' ? t : t?.uid) ?? '').split('|')[0];
export const itemType = (i: Any): string => code(i.type);
export const isArmor = (i?: Any): boolean => !!i && /^[LMH]A$/.test(itemType(i));
export const isShield = (i?: Any): boolean => !!i && itemType(i) === 'S';

export interface CatalogItem {
  ref: string;
  name: string;
  item: Any;
  cat: Exclude<ItemCategory, 'All'>;
  kind: string;
  /** Set for "+1 Weapon" and the like: the ordinary items it can be made from. */
  bases?: Any[];
}

export function classify(i: Any): { cat: CatalogItem['cat']; kind: string } {
  const t = itemType(i);
  if (!isMundane(i)) return { cat: 'Magic items', kind: i.staff ? 'Staffs' : i.weaponCategory || i.weapon ? 'Magic Weapons' : (MAGIC[t] ?? 'Wondrous Items') };
  if (t === 'SCF') return { cat: 'Gear', kind: GEAR.SCF };
  if (i.weaponCategory || t === 'M' || t === 'R') {
    if (i.age === 'modern' || i.age === 'futuristic') return { cat: 'Weapons', kind: 'Modern & Futuristic Weapons' };
    return { cat: 'Weapons', kind: i.weaponCategory ? `${titleCase(i.weaponCategory)} ${t === 'R' ? 'Ranged' : 'Melee'} Weapons` : 'Other Weapons' };
  }
  if (ARMOR[t]) return { cat: 'Armor', kind: ARMOR[t] };
  if (TOOLS[t]) return { cat: 'Tools', kind: TOOLS[t] };
  if (RIDES[t]) return { cat: 'Mounts & vehicles', kind: RIDES[t] };
  if (i.poison) return { cat: 'Gear', kind: 'Poisons' };
  if (i.packContents && / Pack$/.test(i.name)) return { cat: 'Gear', kind: 'Equipment Packs' };
  return { cat: 'Gear', kind: GEAR[t] ?? 'Adventuring Gear' };
}

export function itemCatalog(view: DataView): CatalogItem[] {
  const items = view.items.filter(view.allowed);
  // Arrows are sold as "Arrows (20)", so a single "Arrow" isn't listed.
  const bundled = new Set(items.flatMap((i) => (i.packContents ?? []).map((p: any) => String(typeof p === 'string' ? p : p.item ?? '').toLowerCase())));
  const out: CatalogItem[] = [...items, ...view.magicItems]
    // Weapons a class feature makes (Soulknife's Psychic Blade) aren't something to pick up; coins have their own boxes.
    .filter((i) => itemType(i) !== '$C' && !(i.mastery ?? []).some((m: any) => typeof m !== 'string') && !(bundled.has(lcKey(i.name, i.source)) && (!i.value || GEAR[itemType(i)] === 'Ammunition')))
    .map((i) => ({ ref: refOf(i), name: i.name, item: i, ...classify(i) }));
  for (const v of view.magicVariants) {
    // Modern and futuristic weapons go last.
    const late = (b: Any) => (b.age === 'modern' || b.age === 'futuristic' ? 1 : 0);
    const bases = view.variantBases(v).sort((a, b) => late(a) - late(b));
    if (!bases.length) continue;
    const item = view.variantItem(v, bases[0]);
    // The "(*)" 5etools puts on some variant names isn't in the book.
    const name = String(v.name).replace(/ \(\*\)$/, '');
    out.push({ ref: refOf(v), name, item: { ...item, name, _group: true }, ...classify(item), bases });
  }
  return out.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
}

/* ---- what the list and the reader say about an item ---- */

export const itemDamage = (i: Any): string => (i.dmg1 ? `${i.dmg1} ${DMG[i.dmgType] ?? ''}`.trim() : '');
export function itemAc(i: Any): string {
  if (i.ac == null) return '';
  const t = itemType(i);
  if (t === 'S') return `+${i.ac}`;
  return `${i.ac}${t === 'LA' ? ' + Dex modifier' : t === 'MA' ? ' + Dex modifier (max 2)' : ''}`;
}
export const itemProps = (i: Any): string[] => (i.property ?? []).map((p: any) => PROP[code(p)]).filter(Boolean);
/** Properties with their numbers: "Thrown (20/60)", "Versatile (1d10)". */
export const itemPropsLong = (i: Any): string =>
  (i.property ?? [])
    .map((p: any) => {
      const c = code(p);
      const n = PROP[c];
      return !n ? '' : c === 'V' && i.dmg2 ? `${n} (${i.dmg2})` : /^(T|A|AF)$/.test(c) && i.range ? `${n} (${i.range})` : n;
    })
    .filter(Boolean)
    .join(', ');
export const itemMastery = (i: Any): string[] => (i.mastery ?? []).map(code);
export const itemRarity = (i: Any): string => titleCase(i.rarity ?? '');
/** What it costs; magic items show how rare they are, as the books don't price each one. */
export function itemCost(i: Any): string {
  if (!isMundane(i)) return itemRarity(i);
  const v = i.value;
  if (!v) return '';
  return v % 100 === 0 || v >= 1000 ? `${(v / 100).toLocaleString('en-US')} GP` : v % 10 === 0 ? `${v / 10} SP` : `${v} CP`;
}
export function itemWeight(i: Any): string {
  const w = Number(i.weight);
  if (!w) return '';
  const whole = Math.floor(w);
  const part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[w - whole];
  return `${part ? `${whole || ''}${part}` : w} lb.`;
}
export function itemLine(c: CatalogItem): string {
  const i = c.item;
  if (c.bases) return '';
  const ac = itemAc(i).replace(' modifier', '');
  return [itemDamage(i) || (ac && `AC ${ac}`), itemProps(i).join(', ')].filter(Boolean).join(' · ');
}
const SINGULAR: Record<string, string> = { 'Artisan’s Tools': 'Artisan’s Tools', 'Other Tools': 'Tool', 'Ships and Airships': 'Vehicle', 'Spellcasting Focuses': 'Spellcasting Focus', 'Tack and Harness': 'Tack and Harness' };
/** "Simple Melee Weapon", "Wondrous Item". */
export const kindName = (kind: string): string => SINGULAR[kind] ?? kind.replace(/^Magic (Weapon|Armor|Ammunition)s?$/, 'Magic $1').replace(/([^s])s$/, '$1');

/* ---- filters ---- */

const PRICES: [string, (v: number) => boolean][] = [
  ['Under 1 GP', (v) => v < 100],
  ['1–10 GP', (v) => v >= 100 && v <= 1000],
  ['11–50 GP', (v) => v > 1000 && v <= 5000],
  ['Over 50 GP', (v) => v > 5000],
];
type Facet = 'Kind' | 'Category' | 'Range' | 'Property' | 'Damage' | 'Mastery' | 'Rarity' | 'Attunement' | 'Price' | 'Book';
const FACET: Record<Facet, (c: CatalogItem) => string[]> = {
  Kind: (c) => [c.kind],
  Category: (c) => (c.item.weaponCategory ? [titleCase(c.item.weaponCategory)] : []),
  Range: (c) => [itemType(c.item) === 'R' ? 'Ranged' : 'Melee'],
  Property: (c) => itemProps(c.item),
  Damage: (c) => (c.item.dmgType && DMG[c.item.dmgType] ? [DMG[c.item.dmgType]] : []),
  Mastery: (c) => itemMastery(c.item),
  Rarity: (c) => [itemRarity(c.item)],
  Attunement: (c) => [c.item.reqAttune ? 'Required' : 'Not required'],
  Price: (c) => (c.item.value ? PRICES.filter(([, f]) => f(c.item.value)).map(([n]) => n) : []),
  Book: (c) => [String(c.item.source)],
};
const FACETS_OF: Record<ItemCategory, Facet[]> = {
  All: ['Book'],
  Weapons: ['Category', 'Range', 'Property', 'Damage', 'Mastery', 'Price', 'Book'],
  Armor: ['Kind', 'Price', 'Book'],
  Gear: ['Kind', 'Price', 'Book'],
  Tools: ['Kind', 'Price', 'Book'],
  'Mounts & vehicles': ['Kind', 'Price', 'Book'],
  'Magic items': ['Kind', 'Rarity', 'Attunement', 'Book'],
};

export interface ItemFilter {
  cat: ItemCategory;
  q: string;
  /** Ticked options per filter: any of them within one filter, all filters together. */
  picks: Partial<Record<Facet, string[]>>;
  /** Only items this passes ("Proficient only"). */
  only?: (c: CatalogItem) => boolean;
}

const inCat = (c: CatalogItem, cat: ItemCategory) => cat === 'All' || c.cat === cat;

function passes(c: CatalogItem, f: ItemFilter, skip?: Facet): boolean {
  if (!c.name.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
  if (f.only && !f.only(c)) return false;
  return (Object.entries(f.picks) as [Facet, string[]][]).every(([k, v]) => k === skip || !v.length || FACET[k](c).some((o) => v.includes(o)));
}

export const filterItems = (all: CatalogItem[], f: ItemFilter): CatalogItem[] => all.filter((c) => inCat(c, f.cat) && passes(c, f));

/** The filters for a category, each option with how many items it would show. Filters with one option are left out. */
export function itemFacets(all: CatalogItem[], f: ItemFilter): { name: Facet; options: { value: string; count: number }[] }[] {
  const here = all.filter((c) => inCat(c, f.cat));
  return FACETS_OF[f.cat]
    .map((name) => {
      const counts = new Map<string, number>();
      for (const c of here) {
        const n = passes(c, f, name) ? 1 : 0;
        for (const o of FACET[name](c)) counts.set(o, (counts.get(o) ?? 0) + n);
      }
      const order = name === 'Price' ? PRICES.map(([n]) => n) : name === 'Rarity' ? RARITIES : name === 'Kind' ? KINDS : undefined;
      const options = [...counts].map(([value, count]) => ({ value, count }));
      options.sort((a, b) => (order ? order.indexOf(a.value) - order.indexOf(b.value) : a.value.localeCompare(b.value)));
      return { name, options };
    })
    .filter((x) => x.options.length > 1);
}

/** The book text about an item: its own, then its mastery, its properties and (for tools) what that kind of tool does. */
export function itemRules(view: DataView, i: Any): Any[] {
  const src = view.settings.edition === '2024' ? 'XPHB' : 'PHB';
  const pick = (list: Any[], abbr: string) => {
    const hits = list.filter((x) => x.abbreviation === abbr && x.entries);
    return hits.find((x) => x.source === src) ?? hits.find((x) => x.source === i.source);
  };
  const props = [...new Set<string>((i.property ?? []).map(code))].flatMap((c) => pick(view.data.itemProperties, c)?.entries ?? []);
  const t = itemType(i);
  return [...props, ...(TOOLS[t] ? (pick(view.data.itemTypes, t)?.entries ?? []) : [])];
}
