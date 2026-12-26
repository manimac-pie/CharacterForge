/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A "view" of the game data filtered by the current settings (edition + enabled books),
 * plus lookup helpers that work against the full data so imported characters still
 * resolve even if their books are disabled.
 */
import type { Settings } from '../model/settings';
import { makeVariant, variantFits, variantName } from './magicItems';
import { DEFAULT_IMAGE_URL, type GameData, sameUrl } from './loader';
import { type Any, lcKey, parseRef, reprintSource } from './util';

export interface DataView {
  data: GameData;
  settings: Settings;
  /** Base URL for 5etools images: settings.imageUrl, pinned to the latest release when it's the default. */
  imageUrl: string;
  allowed: (e: Any) => boolean;
  races: Any[];
  backgrounds: Any[];
  feats: Any[];
  optionalFeatures: Any[];
  classes: Any[];
  spells: Any[];
  items: Any[];
  magicItems: Any[];
  magicVariants: Any[];
  /** Beasts to choose from. 2014: the Monster Manual's; 2024: the Player's Handbook's, and all of the Monster Manual's once it's turned on. */
  beasts: Any[];
  languages: Any[];
  findRace: (ref?: string) => Any | undefined;
  findBackground: (ref?: string) => Any | undefined;
  findClass: (ref?: string) => Any | undefined;
  findFeat: (ref?: string) => Any | undefined;
  findOptionalFeature: (ref?: string) => Any | undefined;
  findSpell: (ref?: string) => Any | undefined;
  findBeast: (ref?: string) => Any | undefined;
  /** Ordinary and magic items, including ones a variant makes ("+1 Longsword|XDMG"). */
  findItem: (ref?: string) => Any | undefined;
  /** The ordinary items a variant ("+1 Weapon") can be made from. */
  variantBases: (v: Any) => Any[];
  /** The magic item a variant makes from one of them. */
  variantItem: (v: Any, base: Any) => Any;
  /** What a {@tag name|source} in book text links to: a rule, condition, spell, feat… */
  findTerm: (tag: string, name: string, source?: string) => Any | undefined;
  subclassesOf: (cls: Any) => Any[];
  fluffOf: (kind: 'race' | 'background' | 'class' | 'subclass' | 'item', e?: Any) => Any | undefined;
}

function indexBy(list: Any[]): Map<string, Any> {
  const m = new Map<string, Any>();
  for (const e of list) m.set(lcKey(e.name, e.source), e);
  return m;
}

export function makeView(data: GameData, settings: Settings): DataView {
  const enabled = new Set(settings.sources.map((s) => s.toUpperCase()));
  const allowed = (e: Any): boolean => {
    if (!e || !enabled.has(String(e.source).toUpperCase())) return false;
    if (settings.edition === '2014') return e.edition !== 'one';
    // 2024: hide content that has been reprinted into an enabled (newer) book
    if (Array.isArray(e.reprintedAs) && e.reprintedAs.some((r: any) => enabled.has(reprintSource(r)))) return false;
    return true;
  };

  const raceIdx = indexBy(data.races);
  const bgIdx = indexBy(data.backgrounds);
  const classIdx = indexBy(data.classes);
  const featIdx = indexBy(data.feats);
  const optIdx = indexBy(data.optionalFeatures);
  const spellIdx = indexBy(data.spells);
  const beastIdx = indexBy(data.beasts);
  const itemIdx = indexBy([...data.magicItems, ...data.items]);

  const finder = (idx: Map<string, Any>, defaultSource: string) => (ref?: string) => {
    if (!ref) return undefined;
    const { name, source } = parseRef(ref, defaultSource);
    return idx.get(lcKey(name, source));
  };
  const defSrc = settings.edition === '2024' ? 'XPHB' : 'PHB';

  // Made items are kept, so the same one is always the same object.
  const made = new Map<string, Any | undefined>();
  const variantItem = (v: Any, base: Any): Any => {
    const key = lcKey(variantName(v, base), v.source);
    const have = made.get(key);
    if (have) return have;
    const item = makeVariant(v, base);
    made.set(key, item);
    return item;
  };
  const makeItem = (ref: string): Any | undefined => {
    const { name, source } = parseRef(ref);
    const key = lcKey(name, source);
    if (!made.has(key)) {
      let hit: Any | undefined;
      for (const v of data.magicVariants) {
        if (String(v.source).toLowerCase() !== source.toLowerCase() || !name.toLowerCase().startsWith(String(v.inherits.namePrefix ?? '').toLowerCase())) continue;
        const bases = data.items.filter((b) => variantName(v, b).toLowerCase() === name.toLowerCase() && variantFits(v, b));
        const base = bases.find((b) => b.source === defSrc) ?? bases[0];
        if (base) {
          hit = variantItem(v, base);
          break;
        }
      }
      made.set(key, hit);
    }
    return made.get(key);
  };
  const findBook = finder(itemIdx, 'PHB');
  const findItem = (ref?: string) => findBook(ref) ?? (ref ? makeItem(ref) : undefined);

  const byName = (a: Any, b: Any) => a.name.localeCompare(b.name) || String(a.source).localeCompare(String(b.source));

  return {
    data,
    settings,
    imageUrl: data.defaultImageUrl && sameUrl(settings.imageUrl, DEFAULT_IMAGE_URL) ? data.defaultImageUrl : settings.imageUrl,
    allowed,
    races: data.races.filter(allowed).sort(byName),
    backgrounds: data.backgrounds.filter(allowed).sort(byName),
    feats: data.feats.filter((f) => allowed(f) && !f._isVersion).sort(byName),
    optionalFeatures: data.optionalFeatures.filter(allowed).sort(byName),
    classes: data.classes.filter(allowed).sort(byName),
    spells: data.spells.filter(allowed).sort(byName),
    items: data.items.filter((i) => enabled.has(String(i.source).toUpperCase())).sort(byName),
    magicItems: data.magicItems.filter(allowed).sort(byName),
    magicVariants: data.magicVariants.filter((v) => allowed({ ...v, reprintedAs: v.inherits.reprintedAs })).sort(byName),
    beasts: data.beasts
      .filter((b) => b.cr && (settings.edition === '2014' ? b.edition !== 'one' : b.edition === 'one' && [b, ...(b.otherSources ?? [])].some((x) => enabled.has(String(x.source).toUpperCase()))))
      .sort(byName),
    languages: data.languages.filter(allowed).sort(byName),
    findRace: finder(raceIdx, defSrc),
    findBackground: finder(bgIdx, defSrc),
    findClass: finder(classIdx, defSrc),
    findFeat: finder(featIdx, 'PHB'),
    findOptionalFeature: finder(optIdx, 'PHB'),
    findSpell: finder(spellIdx, 'PHB'),
    findBeast: finder(beastIdx, 'MM'),
    findItem,
    variantBases: (v) => {
      const seen = new Map<string, Any>();
      for (const b of data.items.filter((i) => allowed(i) && variantFits(v, i))) if (!seen.has(b.name) || b.source === defSrc) seen.set(b.name, b);
      return [...seen.values()].sort(byName);
    },
    variantItem,
    findTerm: (tag, name, source) => {
      const finders: Record<string, (ref?: string) => Any | undefined> = { spell: finder(spellIdx, 'PHB'), feat: finder(featIdx, 'PHB'), item: findItem, optfeature: finder(optIdx, 'PHB') };
      if (finders[tag]) return finders[tag](`${name}|${source || 'PHB'}`);
      const g = data.glossary;
      if (!g) return undefined;
      const hit = g.get(`${tag}|${lcKey(name, source || 'PHB')}`);
      if (hit) return hit;
      // Not in the book named (or the 2014 Player's Handbook when none is): this edition's version, else any.
      const all = [...g.entries()].filter(([k]) => k.startsWith(`${tag}|${name.toLowerCase()}|`)).map(([, e]) => e);
      return all.find((e) => e.source === defSrc) ?? all.find((e) => e.beast && (e.edition === 'one') === (settings.edition === '2024')) ?? all[0];
    },
    subclassesOf: (cls: Any) => (cls?.subclasses ?? []).filter(allowed).sort(byName),
    fluffOf: (kind, e) => {
      if (!e) return undefined;
      const m = data.fluff[kind];
      return m.get(lcKey(e.name, e.source)) ?? (e._versionOf ? m.get(lcKey(e._versionOf, e.source)) : undefined) ?? (e.raceName ? m.get(lcKey(e.raceName, e.raceSource)) : undefined);
    },
  };
}
