/* eslint-disable @typescript-eslint/no-explicit-any */
import { expandVersions, resolveCopies } from './resolve';
import { type Any, lcKey } from './util';

export const DEFAULT_DATA_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/';
export const DEFAULT_IMAGE_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/';

export interface SourceInfo {
  id: string;
  name: string;
  group: string;
  published?: string;
}

export interface GameData {
  sources: SourceInfo[];
  races: Any[]; // each has .subraces[] and .versions[]
  backgrounds: Any[];
  feats: Any[];
  optionalFeatures: Any[];
  classes: Any[]; // each has .subclasses[]
  classFeatures: Map<string, Any>;
  subclassFeatures: Map<string, Any>;
  spells: Any[];
  spellLookup: Any;
  items: Any[];
  languages: Any[];
  /** 5etools' Foundry VTT data: structured entryData + active effects for features that are only text elsewhere. */
  foundry: {
    classFeature: Map<string, Any>;
    subclassFeature: Map<string, Any>;
    feat: Map<string, Any>;
    optionalFeature: Map<string, Any>;
    /** Keyed by "name|raceName|raceSource" (lowercase). */
    raceFeature: Map<string, Any>;
  };
  /** Fluff (lore text + images) keyed by lcKey(name, source). */
  fluff: { race: Map<string, Any>; background: Map<string, Any>; class: Map<string, Any> };
}

export type Progress = (done: number, total: number, label: string) => void;

function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, '') + '/' + path;
}

async function getJson(base: string, path: string, optional = false): Promise<any> {
  const res = await fetch(joinUrl(base, path));
  if (!res.ok) {
    if (optional) return {};
    throw new Error(`Failed to load ${path} (${res.status})`);
  }
  return res.json();
}

export function classFeatureKey(name: string, className: string, classSource: string, level: number | string, source?: string): string {
  const cs = classSource || 'PHB';
  return [name, className, cs, String(level), source || cs].join('|').toLowerCase();
}

export function subclassFeatureKey(
  name: string,
  className: string,
  classSource: string,
  scShort: string,
  scSource: string,
  level: number | string,
  source?: string,
): string {
  const cs = classSource || 'PHB';
  const ss = scSource || 'PHB';
  return [name, className, cs, scShort, ss, String(level), source || ss].join('|').toLowerCase();
}

/** Parses "Name|Class|ClassSource|Level|Source" feature refs. */
export function parseClassFeatureRef(ref: string) {
  const [name, className, classSource, level, source] = ref.split('|');
  return { name, className, classSource: classSource || 'PHB', level: Number(level), source: source || classSource || 'PHB' };
}

/** Parses "Name|Class|ClassSource|SubShort|SubSource|Level|Source" subclass feature refs. */
export function parseSubclassFeatureRef(ref: string) {
  const [name, className, classSource, scShort, scSource, level, source] = ref.split('|');
  return {
    name,
    className,
    classSource: classSource || 'PHB',
    scShort,
    scSource: scSource || 'PHB',
    level: Number(level),
    source: source || scSource || 'PHB',
  };
}

const byNameSource = (t: Any, c: Any) => t.name === c.name && t.source === c.source;

export async function loadGameData(base: string, onProgress: Progress = () => {}): Promise<GameData> {
  const [classIndex, spellIndex] = await Promise.all([getJson(base, 'class/index.json'), getJson(base, 'spells/index.json')]);
  const files: string[] = [
    'books.json',
    'adventures.json',
    'races.json',
    'backgrounds.json',
    'feats.json',
    'optionalfeatures.json',
    'items-base.json',
    'items.json',
    'languages.json',
    'generated/gendata-spell-source-lookup.json',
    ...Object.values(classIndex as Record<string, string>).map((f) => `class/${f}`),
    ...Object.values(spellIndex as Record<string, string>).map((f) => `spells/${f}`),
  ];
  const optional = new Set<string>([
    'fluff-races.json',
    'fluff-backgrounds.json',
    'class/foundry.json',
    'foundry-feats.json',
    'foundry-races.json',
    'foundry-optionalfeatures.json',
    ...Object.keys(classIndex as Record<string, string>).map((k) => `class/fluff-class-${k}.json`),
  ]);
  files.push(...optional);
  let done = 0;
  onProgress(0, files.length, 'Starting…');
  const raw: Record<string, any> = {};
  await Promise.all(
    files.map(async (f) => {
      raw[f] = await getJson(base, f, optional.has(f));
      done++;
      onProgress(done, files.length, f);
    }),
  );
  return processRaw(raw);
}

export function processRaw(raw: Record<string, any>): GameData {
  const get = (f: string, key: string): Any[] => raw[f]?.[key] ?? [];

  // Sources
  const sources: SourceInfo[] = [
    ...get('books.json', 'book').map((b) => ({ id: b.id, name: b.name, group: b.group || 'other', published: b.published })),
    ...get('adventures.json', 'adventure').map((a) => ({ id: a.id, name: a.name, group: 'adventure', published: a.published })),
  ];

  // Races
  const races = resolveCopies(get('races.json', 'race'), byNameSource).map((r) => ({ ...r }));
  const subraces = resolveCopies(
    get('races.json', 'subrace'),
    (t, c) => t.name === c.name && t.source === c.source && t.raceName === c.raceName && t.raceSource === c.raceSource,
  );
  for (const r of races) {
    r.subraces = subraces.filter((s) => s.raceName === r.name && s.raceSource === r.source);
    r.versions = expandVersions(r);
  }

  // Classes
  const classes: Any[] = [];
  const subclasses: Any[] = [];
  const classFeatures = new Map<string, Any>();
  const subclassFeatures = new Map<string, Any>();
  const cfList: Any[] = [];
  const scfList: Any[] = [];
  for (const [f, json] of Object.entries(raw)) {
    if (!f.startsWith('class/class-')) continue; // skip index, fluff and foundry files
    classes.push(...(json.class ?? []));
    subclasses.push(...(json.subclass ?? []));
    cfList.push(...(json.classFeature ?? []));
    scfList.push(...(json.subclassFeature ?? []));
  }
  const resolvedClasses = resolveCopies(classes, byNameSource);
  const resolvedSubclasses = resolveCopies(
    subclasses,
    (t, c) => t.name === c.name && t.source === c.source && t.className === c.className && (t.classSource || 'PHB') === (c.classSource || 'PHB'),
  );
  for (const cf of resolveCopies(cfList, (t, c) => byNameSource(t, c) && t.className === c.className && t.level === c.level)) {
    classFeatures.set(classFeatureKey(cf.name, cf.className, cf.classSource, cf.level, cf.source), cf);
  }
  for (const f of resolveCopies(scfList, (t, c) => byNameSource(t, c) && t.className === c.className && t.level === c.level && t.subclassShortName === c.subclassShortName)) {
    subclassFeatures.set(subclassFeatureKey(f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, f.level, f.source), f);
  }
  for (const c of resolvedClasses) {
    c.subclasses = resolvedSubclasses.filter((s) => s.className === c.name && (s.classSource || 'PHB') === c.source);
  }

  // Spells
  const spells: Any[] = [];
  for (const [f, json] of Object.entries(raw)) {
    if (f.startsWith('spells/') && !f.endsWith('index.json')) spells.push(...(json.spell ?? []));
  }

  // Items: base items + mundane gear (skip magic items)
  const items = [
    ...get('items-base.json', 'baseitem'),
    ...resolveCopies(get('items.json', 'item'), byNameSource).filter((i) => !i.rarity || i.rarity === 'none'),
  ];

  // Feats: expand _versions (e.g. "Magic Initiate; Cleric") so background refs resolve.
  const baseFeats = resolveCopies(get('feats.json', 'feat'), byNameSource);
  const feats = [...baseFeats];
  for (const f of baseFeats) for (const v of expandVersions(f)) feats.push({ ...v, _isVersion: true });

  // Fluff
  const fluffMap = (list: Any[]) => {
    const m = new Map<string, Any>();
    for (const f of resolveCopies(list, byNameSource)) m.set(lcKey(f.name, f.source), f);
    return m;
  };
  const classFluff: Any[] = [];
  for (const [f, json] of Object.entries(raw)) if (f.startsWith('class/fluff-class-')) classFluff.push(...(json.classFluff ?? []));

  // Foundry data
  const fcls = raw['class/foundry.json'] ?? {};
  const foundry = {
    classFeature: new Map<string, Any>(),
    subclassFeature: new Map<string, Any>(),
    feat: new Map<string, Any>(),
    optionalFeature: new Map<string, Any>(),
    raceFeature: new Map<string, Any>(),
  };
  for (const f of fcls.classFeature ?? []) foundry.classFeature.set(classFeatureKey(f.name, f.className, f.classSource, f.level, f.source), f);
  for (const f of fcls.subclassFeature ?? [])
    foundry.subclassFeature.set(subclassFeatureKey(f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, f.level, f.source), f);
  for (const f of get('foundry-feats.json', 'feat')) foundry.feat.set(lcKey(f.name, f.source), f);
  for (const f of get('foundry-optionalfeatures.json', 'optionalfeature')) foundry.optionalFeature.set(lcKey(f.name, f.source), f);
  for (const f of get('foundry-races.json', 'raceFeature')) if (f.raceName) foundry.raceFeature.set(`${f.name}|${f.raceName}|${f.raceSource}`.toLowerCase(), f);

  return {
    sources,
    foundry,
    races,
    backgrounds: resolveCopies(get('backgrounds.json', 'background'), byNameSource),
    feats,
    optionalFeatures: resolveCopies(get('optionalfeatures.json', 'optionalfeature'), byNameSource),
    classes: resolvedClasses.filter((c) => c.classFeatures),
    classFeatures,
    subclassFeatures,
    spells,
    spellLookup: raw['generated/gendata-spell-source-lookup.json'] ?? {},
    items,
    languages: get('languages.json', 'language'),
    fluff: {
      race: fluffMap(get('fluff-races.json', 'raceFluff')),
      background: fluffMap(get('fluff-backgrounds.json', 'backgroundFluff')),
      class: fluffMap(classFluff),
    },
  };
}
