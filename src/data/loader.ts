/* eslint-disable @typescript-eslint/no-explicit-any */
import { BEAST_FILES, beastsFrom } from './beasts';
import { correctBackground, correctFeat, correctRace, correctSubclass, correctSubrace } from './corrections';
import { expandItemStatblocks } from './itemText';
import { isMundane, withItemText } from './magicItems';
import { forNewerClasses } from './olderSubclasses';
import { expandVersions, resolveCopies } from './resolve';
import { type Any, lcKey } from './util';

export const DEFAULT_DATA_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/';
export const DEFAULT_IMAGE_URL = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/';
/** 5etools' community homebrew & third-party repository (same JSON format). */
export const HOMEBREW_URL = 'https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/';

export const sameUrl = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

// Looked up once per page load, so a new 5etools release is picked up on the next visit.
const releaseCache = new Map<string, Promise<string | null>>();

/** Tag of a repo's latest stable GitHub release (e.g. "v2.42.0"), or null if GitHub can't be reached. */
function latestRelease(repo: string): Promise<string | null> {
  let p = releaseCache.get(repo);
  if (!p) {
    p = fetch(`https://api.github.com/repos/${repo}/releases/latest`)
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => (j && typeof j.tag_name === 'string' ? j.tag_name : null))
      .catch(() => null);
    releaseCache.set(repo, p);
  }
  return p;
}

/**
 * The default 5etools URLs point at the `main` branch; swap that for the latest stable release.
 * Custom URLs are left alone, and if the release can't be looked up we fall back to `main`.
 */
async function pinToRelease(url: string, defaultUrl: string, repo: string): Promise<{ url: string; version?: string }> {
  if (!sameUrl(url, defaultUrl)) return { url };
  const tag = await latestRelease(repo);
  return tag ? { url: defaultUrl.replace('/main/', `/${encodeURIComponent(tag)}/`), version: tag } : { url };
}

export const resolveDataUrl = (url: string) => pinToRelease(url, DEFAULT_DATA_URL, '5etools-mirror-3/5etools-src');
export const resolveImageUrl = (url: string) => pinToRelease(url, DEFAULT_IMAGE_URL, '5etools-mirror-3/5etools-img');

/**
 * A homebrew entry in settings is a path inside the homebrew repo ("collection/Avantris; Crooked Moon.json"), a full URL,
 * or a file the user uploaded: "upload:<hash>/<file name>", whose contents are kept in settings.homebrewFiles.
 */
export function homebrewUrl(entry: string): string {
  if (/^https?:\/\//i.test(entry)) return entry;
  return HOMEBREW_URL + entry.split('/').map(encodeURIComponent).join('/');
}

const UPLOAD = 'upload:';
export const isUploadedBrew = (entry: string) => entry.startsWith(UPLOAD);

/** The entry for an uploaded file. The hash of its text tells a changed file from the one already loaded. */
export function uploadedBrewEntry(fileName: string, text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${UPLOAD}${(h >>> 0).toString(36)}/${fileName.replace(/\//g, '_')}`;
}

export function homebrewLabel(entry: string): string {
  // A 5etools share link saved as if it were a file.
  if (/loadexthomebrew/i.test(entry)) return '5etools link';
  const file = entry.split('/').pop() ?? entry;
  let name = file;
  if (!isUploadedBrew(entry)) {
    try {
      name = decodeURIComponent(file);
    } catch {
      /* a "%" that isn't an escape: show it as it is */
    }
  }
  return name.replace(/\.json$/i, '');
}

/** Does this parsed JSON hold anything a character can use? (Not a character file, not some other JSON.) */
export function isHomebrewJson(json: unknown): boolean {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return false;
  return Object.entries(json).some(([k, v]) => Array.isArray(v) && v.length > 0 && (k in BREW_TARGETS || BREW_EXTRA_KEYS.includes(k)));
}

export interface SourceInfo {
  id: string;
  name: string;
  group: string;
  published?: string;
  /** Path of the cover among the 5etools images. */
  cover?: string;
  /** Short label shown in lists (homebrew abbreviations like "TCM'24"). */
  abbreviation?: string;
  /** For homebrew: the settings entry the source came from. */
  brew?: string;
  /** Edition guessed from the book's name ("(2024)", "'14"…). */
  edition?: 'classic' | 'one';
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
  /** Ordinary items only, so magic ones never turn up among weapon, tool or starting gear choices. */
  items: Any[];
  magicItems: Any[];
  /** "+1 Weapon", "Flame Tongue"…: magic items made from an ordinary one (see magicItems.ts). */
  magicVariants: Any[];
  /** For Wild Shape and the ranger's companions; their stat block is their `entries`. */
  beasts: Any[];
  /** What weapon properties and kinds of tools do, as book text. */
  itemProperties: Any[];
  itemTypes: Any[];
  languages: Any[];
  /** Skill descriptions (PHB + XPHB). */
  skills: Any[];
  /** Weapon mastery properties (2024): Cleave, Graze, Nick, Push, Sap, Slow, Topple, Vex. */
  itemMasteries: Any[];
  /** 5etools' Foundry VTT data: structured entryData + active effects for features that are only text elsewhere. */
  foundry: {
    classFeature: Map<string, Any>;
    subclassFeature: Map<string, Any>;
    feat: Map<string, Any>;
    optionalFeature: Map<string, Any>;
    /** Keyed by "name|raceName|raceSource" (lowercase). */
    raceFeature: Map<string, Any>;
  };
  /** Rules, conditions, actions, senses and the like that book text links to, keyed by "tag|name|source" (lowercase). */
  glossary?: Map<string, Any>;
  /** Homebrew files that failed to load. */
  brewErrors?: string[];
  /** The settings entries of those files. */
  brewFailed?: string[];
  /** 5etools release the official data came from (e.g. "v2.42.0"); unset for a custom data URL or the `main` fallback. */
  version?: string;
  /** The default image URL pinned to the latest 5etools-img release (unset if it couldn't be looked up). */
  defaultImageUrl?: string;
  /** Fluff (lore text + images) keyed by lcKey(name, source). */
  fluff: { race: Map<string, Any>; background: Map<string, Any>; class: Map<string, Any>; subclass: Map<string, Any>; item: Map<string, Any> };
}

export type Progress = (done: number, total: number, label: string) => void;

function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, '') + '/' + path;
}

// Responses are cached for the page's lifetime, so adding homebrew doesn't re-download the official data.
const jsonCache = new Map<string, Promise<any>>();

async function fetchJsonCached(url: string, optional: boolean): Promise<any> {
  let p = jsonCache.get(url);
  if (!p) {
    p = fetch(url).then(async (res) => {
      if (!res.ok) {
        const err = new Error(`Failed to load ${url.split('/').slice(-2).join('/')} (${res.status})`);
        (err as any).status = res.status;
        throw err;
      }
      return res.json();
    });
    jsonCache.set(url, p);
    p.catch(() => jsonCache.delete(url));
  }
  try {
    return await p;
  } catch (e) {
    if (optional) return {};
    throw e;
  }
}

async function getJson(base: string, path: string, optional = false): Promise<any> {
  return fetchJsonCached(joinUrl(base, path), optional);
}

export function fetchJson(url: string): Promise<any> {
  return fetchJsonCached(url, false);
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

/** `uploads`: the contents of uploaded homebrew files, by entry (settings.homebrewFiles). */
export async function loadGameData(dataUrl: string, onProgress: Progress = () => {}, homebrew: string[] = [], uploads: Record<string, unknown> = {}): Promise<GameData> {
  const [{ url: base, version }, img] = await Promise.all([resolveDataUrl(dataUrl), resolveImageUrl(DEFAULT_IMAGE_URL)]);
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
    'skills.json',
    'fluff-backgrounds.json',
    'fluff-items.json',
    'magicvariants.json',
    'class/foundry.json',
    'foundry-feats.json',
    'foundry-races.json',
    'foundry-optionalfeatures.json',
    'variantrules.json',
    'conditionsdiseases.json',
    'actions.json',
    'senses.json',
    ...BEAST_FILES,
    ...Object.keys(classIndex as Record<string, string>).map((k) => `class/fluff-class-${k}.json`),
  ]);
  files.push(...optional);
  let done = 0;
  const total = files.length + homebrew.length;
  onProgress(0, total, 'Starting…');
  const raw: Record<string, any> = {};
  const brews: { entry: string; json: any }[] = [];
  const brewErrors: string[] = [];
  const brewFailed: string[] = [];
  await Promise.all([
    ...files.map(async (f) => {
      raw[f] = await getJson(base, f, optional.has(f));
      done++;
      onProgress(done, total, f);
    }),
    ...homebrew.map(async (entry) => {
      try {
        brews.push({ entry, json: isUploadedBrew(entry) ? uploadedJson(entry, uploads) : await fetchJson(homebrewUrl(entry)) });
      } catch (e) {
        brewFailed.push(entry);
        brewErrors.push(`${homebrewLabel(entry)}: ${e instanceof Error ? e.message : String(e)}`);
      }
      done++;
      onProgress(done, total, entry);
    }),
  ]);
  // Keep the settings order so results are stable
  brews.sort((a, b) => homebrew.indexOf(a.entry) - homebrew.indexOf(b.entry));
  const merged = { ...raw };
  const brewSources: SourceInfo[] = [];
  brews.forEach((b, i) => brewSources.push(...mergeBrew(merged, b.json, b.entry, i)));
  const data = processRaw(merged);
  data.sources.push(...brewSources);
  data.brewErrors = brewErrors;
  data.brewFailed = brewFailed;
  data.version = version;
  if (img.version) data.defaultImageUrl = img.url;
  return data;
}

function uploadedJson(entry: string, uploads: Record<string, unknown>): unknown {
  const json = uploads[entry];
  if (!json || typeof json !== 'object') throw new Error('the uploaded file isn’t saved with this character. Upload it again in Settings.');
  // A copy: building the data adds properties to its entries, and the original is saved with the character.
  return structuredClone(json);
}

/** Homebrew keys handled outside BREW_TARGETS (see mergeBrew). */
const BREW_EXTRA_KEYS = ['spell', 'class', 'classFeature', 'subclass', 'subclassFeature', 'classFluff', 'subclassFluff'];

/** Homebrew classes and subclasses go in files of this name, one per book. */
const BREW_CLASSES = 'class/class-homebrew-';

/** Where each homebrew key goes in the official file layout. */
const BREW_TARGETS: Record<string, [string, string]> = {
  race: ['races.json', 'race'],
  subrace: ['races.json', 'subrace'],
  background: ['backgrounds.json', 'background'],
  feat: ['feats.json', 'feat'],
  optionalfeature: ['optionalfeatures.json', 'optionalfeature'],
  item: ['items.json', 'item'],
  baseitem: ['items-base.json', 'baseitem'],
  itemProperty: ['items-base.json', 'itemProperty'],
  itemType: ['items-base.json', 'itemType'],
  itemEntry: ['items-base.json', 'itemEntry'],
  itemMastery: ['items-base.json', 'itemMastery'],
  itemFluff: ['fluff-items.json', 'itemFluff'],
  magicvariant: ['magicvariants.json', 'magicvariant'],
  language: ['languages.json', 'language'],
  raceFluff: ['fluff-races.json', 'raceFluff'],
  backgroundFluff: ['fluff-backgrounds.json', 'backgroundFluff'],
  foundryRaceFeature: ['foundry-races.json', 'raceFeature'],
  foundryFeat: ['foundry-feats.json', 'feat'],
  foundryOptionalfeature: ['foundry-optionalfeatures.json', 'optionalfeature'],
  foundryClassFeature: ['class/foundry.json', 'classFeature'],
  foundrySubclassFeature: ['class/foundry.json', 'subclassFeature'],
};

function guessEdition(name: string, abbr: string): 'classic' | 'one' | undefined {
  const t = `${name} ${abbr}`;
  if (/2024|'24\b|\b5\.5|\b2024e/i.test(t)) return 'one';
  if (/2014|'14\b/i.test(t)) return 'classic';
  return undefined;
}

/** Homebrew keeps the tables of its text ("Technology Domain Spells") in a list of their own: puts them back where they belong. */
function withTables(node: any, tables: any[]): any {
  if (Array.isArray(node)) return node.map((n) => withTables(n, tables));
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'statblock' && node.tag === 'table') {
    const t = tables.find((x) => x.name === node.name && x.source === node.source);
    return t?.rows ? { ...t, type: 'table', caption: t.caption ?? t.name } : node;
  }
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, withTables(v, tables)]));
}

/** Merges a homebrew file into the raw official data (without mutating cached official JSON). Returns its sources. */
function mergeBrew(raw: Record<string, any>, brew: any, entry: string, idx: number): SourceInfo[] {
  const metaSources: any[] = brew?._meta?.sources ?? [];
  const sources: SourceInfo[] = metaSources.map((m) => ({
    id: m.json,
    name: m.full ?? m.json,
    abbreviation: m.abbreviation,
    group: 'homebrew',
    brew: entry,
    edition: guessEdition(m.full ?? '', m.abbreviation ?? ''),
  }));
  const edBySource = new Map(sources.map((x) => [x.id, x.edition]));
  const tag = (list: any[]) =>
    list.map((e) => (e && typeof e === 'object' && !e.edition && edBySource.get(e.source) ? { ...e, edition: edBySource.get(e.source) } : e));
  const push = (file: string, key: string, items: any[]) => {
    raw[file] = { ...(raw[file] ?? {}), [key]: [...(raw[file]?.[key] ?? []), ...items] };
  };
  const tables: any[] = Array.isArray(brew?.table) ? brew.table : [];
  for (const [k, list] of Object.entries(brew ?? {})) {
    if (!Array.isArray(list) || !list.length) continue;
    const v = tables.length ? withTables(list, tables) : list;
    if (BREW_TARGETS[k]) push(BREW_TARGETS[k][0], BREW_TARGETS[k][1], tag(v));
    else if (k === 'spell') push(`spells/homebrew-${idx}.json`, 'spell', tag(v));
    else if (k === 'class' || k === 'classFeature' || k === 'subclass' || k === 'subclassFeature') push(`${BREW_CLASSES}${idx}.json`, k, tag(v));
    else if (k === 'classFluff' || k === 'subclassFluff') push(`class/fluff-class-homebrew-${idx}.json`, k, v);
  }
  return sources;
}

export function processRaw(raw: Record<string, any>): GameData {
  const get = (f: string, key: string): Any[] => raw[f]?.[key] ?? [];

  // Sources
  const sources: SourceInfo[] = [
    ...get('books.json', 'book').map((b) => ({ id: b.id, name: b.name, group: b.group || 'other', published: b.published, cover: b.cover?.path })),
    ...get('adventures.json', 'adventure').map((a) => ({ id: a.id, name: a.name, group: 'adventure', published: a.published, cover: a.cover?.path })),
  ];

  // Races
  const races = resolveCopies(get('races.json', 'race'), byNameSource).map((r) => ({ ...correctRace(r) }));
  const subraces = resolveCopies(
    get('races.json', 'subrace'),
    (t, c) => t.name === c.name && t.source === c.source && t.raceName === c.raceName && t.raceSource === c.raceSource,
  ).map(correctSubrace);
  for (const r of races) {
    r.subraces = subraces.filter((s) => s.raceName === r.name && s.raceSource === r.source);
    r.versions = expandVersions(r);
  }

  // Classes
  const classes: Any[] = [];
  const subclasses: Any[] = [];
  /** Which file each subclass is from. */
  const subclassFile: string[] = [];
  const classFeatures = new Map<string, Any>();
  const subclassFeatures = new Map<string, Any>();
  const cfList: Any[] = [];
  const scfList: Any[] = [];
  for (const [f, json] of Object.entries(raw)) {
    if (!f.startsWith('class/class-')) continue; // skip index, fluff and foundry files
    classes.push(...(json.class ?? []));
    subclasses.push(...(json.subclass ?? []));
    subclassFile.push(...(json.subclass ?? []).map(() => f));
    cfList.push(...(json.classFeature ?? []));
    scfList.push(...(json.subclassFeature ?? []));
  }
  const resolvedClasses = resolveCopies(classes, byNameSource);
  const resolvedSubclasses = resolveCopies(
    subclasses,
    (t, c) => t.name === c.name && t.source === c.source && t.className === c.className && (t.classSource || 'PHB') === (c.classSource || 'PHB'),
  ).map(correctSubclass);
  for (const cf of resolveCopies(cfList, (t, c) => byNameSource(t, c) && t.className === c.className && t.level === c.level)) {
    classFeatures.set(classFeatureKey(cf.name, cf.className, cf.classSource, cf.level, cf.source), cf);
  }
  for (const f of resolveCopies(scfList, (t, c) => byNameSource(t, c) && t.className === c.className && t.level === c.level && t.subclassShortName === c.subclassShortName)) {
    subclassFeatures.set(subclassFeatureKey(f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, f.level, f.source), f);
  }

  // Spells
  const spells: Any[] = [];
  for (const [f, json] of Object.entries(raw)) {
    if (f.startsWith('spells/') && !f.endsWith('index.json')) spells.push(...(json.spell ?? []));
  }

  // Items: base items + mundane gear, with magic items kept apart
  const sharedText = get('items-base.json', 'itemEntry');
  // Together, because homebrew weapons and armor are often copies of official ones (and take their name from them).
  const allItems = resolveCopies([...get('items-base.json', 'baseitem'), ...get('items.json', 'item')], byNameSource)
    .filter((i) => i.name)
    .map((i) => withItemText(i, sharedText));
  const items = allItems.filter(isMundane);
  const variantSource = (v: Any) => v.source ?? v.inherits?.source;
  const magicVariants = resolveCopies(get('magicvariants.json', 'magicvariant'), (t, c) => t.name === c.name && variantSource(t) === c.source)
    .filter((v) => v.inherits)
    .map((v) => ({ ...v, source: variantSource(v) }));
  // Item stat blocks in feature text (Soulknife's Psychic Blade) become the item's traits.
  const itemIdx = new Map(items.map((i) => [lcKey(i.name, i.source), i]));
  const masteries = get('items-base.json', 'itemMastery');
  for (const m of [classFeatures, subclassFeatures])
    for (const [k, f] of m) if (JSON.stringify(f.entries ?? []).includes('"statblock"')) m.set(k, { ...f, entries: expandItemStatblocks(f.entries, (n, s) => itemIdx.get(lcKey(n, s)), masteries) });

  // Feats: expand _versions (e.g. "Magic Initiate; Cleric") so background refs resolve.
  const baseFeats = resolveCopies(get('feats.json', 'feat'), byNameSource).map(correctFeat);
  const feats = [...baseFeats];
  for (const f of baseFeats) for (const v of expandVersions(f)) feats.push({ ...v, _isVersion: true });

  // Fluff
  const fluffMap = (list: Any[]) => {
    const m = new Map<string, Any>();
    for (const f of resolveCopies(list, byNameSource)) m.set(lcKey(f.name, f.source), f);
    return m;
  };
  const classFluff: Any[] = [];
  const subclassFluff: Any[] = [];
  for (const [f, json] of Object.entries(raw)) {
    if (!f.startsWith('class/fluff-class-')) continue;
    classFluff.push(...(json.classFluff ?? []));
    subclassFluff.push(...(json.subclassFluff ?? []));
  }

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
  const brewFiles = [...new Set(subclassFile)].filter((f) => f.startsWith(BREW_CLASSES));
  const newerSubclasses = brewFiles.flatMap((f) => forNewerClasses(resolvedSubclasses.filter((_, i) => subclassFile[i] === f), resolvedClasses, subclassFeatures, foundry.subclassFeature));
  for (const c of resolvedClasses) {
    c.subclasses = [...resolvedSubclasses, ...newerSubclasses].filter((s) => s.className === c.name && (s.classSource || 'PHB') === c.source);
  }
  for (const f of get('foundry-feats.json', 'feat')) foundry.feat.set(lcKey(f.name, f.source), f);
  for (const f of get('foundry-optionalfeatures.json', 'optionalfeature')) foundry.optionalFeature.set(lcKey(f.name, f.source), f);
  for (const f of get('foundry-races.json', 'raceFeature')) if (f.raceName) foundry.raceFeature.set(`${f.name}|${f.raceName}|${f.raceSource}`.toLowerCase(), f);

  const beasts = beastsFrom(BEAST_FILES.flatMap((f) => get(f, 'monster')));

  const glossary = new Map<string, Any>();
  const gloss = (tag: string, list: Any[]) => list.forEach((e) => glossary.set(`${tag}|${lcKey(e.name, e.source)}`, e));
  gloss('variantrule', get('variantrules.json', 'variantrule'));
  gloss('condition', get('conditionsdiseases.json', 'condition'));
  gloss('disease', get('conditionsdiseases.json', 'disease'));
  gloss('status', get('conditionsdiseases.json', 'status'));
  gloss('action', get('actions.json', 'action'));
  gloss('sense', get('senses.json', 'sense'));
  gloss('skill', get('skills.json', 'skill'));
  gloss('itemMastery', get('items-base.json', 'itemMastery'));
  gloss('language', get('languages.json', 'language'));
  gloss('creature', beasts);

  return {
    sources,
    foundry,
    glossary,
    races,
    backgrounds: resolveCopies(get('backgrounds.json', 'background'), byNameSource).map(correctBackground),
    feats,
    optionalFeatures: resolveCopies(get('optionalfeatures.json', 'optionalfeature'), byNameSource),
    classes: resolvedClasses.filter((c) => c.classFeatures),
    classFeatures,
    subclassFeatures,
    spells,
    spellLookup: raw['generated/gendata-spell-source-lookup.json'] ?? {},
    items,
    magicItems: allItems.filter((i) => !isMundane(i)),
    magicVariants,
    beasts,
    itemProperties: get('items-base.json', 'itemProperty'),
    itemTypes: get('items-base.json', 'itemType'),
    languages: get('languages.json', 'language'),
    itemMasteries: get('items-base.json', 'itemMastery'),
    skills: get('skills.json', 'skill'),
    fluff: {
      race: fluffMap(get('fluff-races.json', 'raceFluff')),
      background: fluffMap(get('fluff-backgrounds.json', 'backgroundFluff')),
      class: fluffMap(classFluff),
      subclass: fluffMap(subclassFluff),
      item: fluffMap(get('fluff-items.json', 'itemFluff')),
    },
  };
}
