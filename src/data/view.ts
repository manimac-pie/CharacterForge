/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A "view" of the game data filtered by the current settings (edition + enabled books),
 * plus lookup helpers that work against the full data so imported characters still
 * resolve even if their books are disabled.
 */
import type { Settings } from '../model/settings';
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
  languages: Any[];
  findRace: (ref?: string) => Any | undefined;
  findBackground: (ref?: string) => Any | undefined;
  findClass: (ref?: string) => Any | undefined;
  findFeat: (ref?: string) => Any | undefined;
  findOptionalFeature: (ref?: string) => Any | undefined;
  findSpell: (ref?: string) => Any | undefined;
  findItem: (ref?: string) => Any | undefined;
  /** What a {@tag name|source} in book text links to: a rule, condition, spell, feat… */
  findTerm: (tag: string, name: string, source?: string) => Any | undefined;
  subclassesOf: (cls: Any) => Any[];
  fluffOf: (kind: 'race' | 'background' | 'class' | 'subclass', e?: Any) => Any | undefined;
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
  const itemIdx = indexBy(data.items);

  const finder = (idx: Map<string, Any>, defaultSource: string) => (ref?: string) => {
    if (!ref) return undefined;
    const { name, source } = parseRef(ref, defaultSource);
    return idx.get(lcKey(name, source));
  };
  const defSrc = settings.edition === '2024' ? 'XPHB' : 'PHB';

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
    languages: data.languages.filter(allowed).sort(byName),
    findRace: finder(raceIdx, defSrc),
    findBackground: finder(bgIdx, defSrc),
    findClass: finder(classIdx, defSrc),
    findFeat: finder(featIdx, 'PHB'),
    findOptionalFeature: finder(optIdx, 'PHB'),
    findSpell: finder(spellIdx, 'PHB'),
    findItem: finder(itemIdx, 'PHB'),
    findTerm: (tag, name, source) => {
      const finders: Record<string, (ref?: string) => Any | undefined> = { spell: finder(spellIdx, 'PHB'), feat: finder(featIdx, 'PHB'), item: finder(itemIdx, 'PHB'), optfeature: finder(optIdx, 'PHB') };
      if (finders[tag]) return finders[tag](`${name}|${source || 'PHB'}`);
      const g = data.glossary;
      if (!g) return undefined;
      const hit = g.get(`${tag}|${lcKey(name, source || 'PHB')}`);
      if (hit) return hit;
      // Not in the book named (or the 2014 Player's Handbook when none is): this edition's version, else any.
      const all = [...g.entries()].filter(([k]) => k.startsWith(`${tag}|${name.toLowerCase()}|`)).map(([, e]) => e);
      return all.find((e) => e.source === defSrc) ?? all[0];
    },
    subclassesOf: (cls: Any) => (cls?.subclasses ?? []).filter(allowed).sort(byName),
    fluffOf: (kind, e) => {
      if (!e) return undefined;
      const m = data.fluff[kind];
      return m.get(lcKey(e.name, e.source)) ?? (e._versionOf ? m.get(lcKey(e._versionOf, e.source)) : undefined) ?? (e.raceName ? m.get(lcKey(e.raceName, e.raceSource)) : undefined);
    },
  };
}
