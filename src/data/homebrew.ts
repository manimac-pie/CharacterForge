/* eslint-disable @typescript-eslint/no-explicit-any */
/* 5etools' homebrew collection: its index, the links people share, and what a book contains. */
import { type GameData, HOMEBREW_URL, fetchJson, homebrewLabel, homebrewUrl, isHomebrewJson, isUploadedBrew } from './loader';

/** Kinds of content a character can use, in the order they're listed. */
export const CHAR_PROPS = ['class', 'subclass', 'race', 'subrace', 'background', 'feat', 'spell', 'optionalfeature', 'item', 'baseitem', 'magicvariant'];
const GITHUB = 'https://raw.githubusercontent.com/';

export interface BrewBook {
  /** The entry in settings.homebrew: a path in the homebrew repo, a full URL or an uploaded file. */
  entry: string;
  title: string;
  publisher: string;
  abbreviation: string;
  /** Has something a character can use. */
  usable: boolean;
  search: string;
}

export interface BrewIndex {
  books: BrewBook[];
  byEntry: Map<string, BrewBook>;
  /** Lowercase source id ("crookedmoon24") → entry. */
  bySource: Map<string, string>;
  /** Entry → cover picture. */
  covers: Record<string, string>;
}

const bare = (name: string) => name.replace(/ \((2014|2024)\)$/, '');

/** One title for a file with several sources: "The Crooked Moon (2024)" and "(2014)" → "The Crooked Moon". */
export function bookTitle(names: string[], fallback: string): string {
  const own = names.filter(Boolean);
  if (!own.length) return fallback;
  if (own.length > 1 && new Set(own.map(bare)).size === 1) return bare(own[0]);
  return own[0];
}

/** Collection files are named "Publisher; Title.json". */
function publisherOf(entry: string): string {
  const label = homebrewLabel(entry);
  return !isUploadedBrew(entry) && label.includes('; ') ? label.split('; ')[0] : '';
}

export function buildIndex(meta: Record<string, any>, props: Record<string, Record<string, unknown>>, sources: Record<string, string>, covers: Record<string, string>): BrewIndex {
  const usable = new Set(CHAR_PROPS.flatMap((p) => Object.keys(props[p] ?? {})));
  const books = [...new Set([...usable, ...Object.values(sources)])].map((entry): BrewBook => {
    const m = meta[entry.split('/').pop()!] ?? {};
    const label = homebrewLabel(entry);
    const names: string[] = m.n ?? [];
    const publisher = publisherOf(entry);
    return {
      entry,
      title: bookTitle(names, publisher ? label.slice(publisher.length + 2) : label),
      publisher,
      abbreviation: m.a?.[0] ?? '',
      usable: usable.has(entry),
      search: `${label} ${names.join(' ')} ${(m.a ?? []).join(' ')}`.toLowerCase(),
    };
  });
  books.sort((a, b) => a.title.localeCompare(b.title));
  return {
    books,
    byEntry: new Map(books.map((b) => [b.entry, b])),
    bySource: new Map(Object.entries(sources).map(([id, path]) => [id.toLowerCase(), path])),
    covers: Object.fromEntries(Object.entries(covers).map(([k, v]) => [k, GITHUB + v])),
  };
}

export async function loadBrewIndex(): Promise<BrewIndex> {
  const [meta, props, sources, covers] = await Promise.all([
    fetchJson(`${HOMEBREW_URL}_generated/index-meta.json`),
    fetchJson(`${HOMEBREW_URL}_generated/index-props.json`),
    fetchJson(`${HOMEBREW_URL}_generated/index-sources.json`),
    import('./homebrewCovers.json').then((m) => m.default as Record<string, string>),
  ]);
  return buildIndex(meta, props, sources, covers);
}

export function searchBrews(index: BrewIndex, q: string): BrewBook[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return index.books.filter((b) => b.usable && terms.every((t) => b.search.includes(t))).slice(0, 40);
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const SHARE = /loadexthomebrew:([^,&]*)/i;

/**
 * What a pasted link points at, or null if the text isn't a link. Two kinds: a 5etools share link, which lists source ids
 * ("…#blankhash,loadexthomebrew:crookedmoon24~crookedmoon14"), and the address of one homebrew .json file.
 */
export function parseBrewLink(text: string): { ids: string[] } | { entry: string } | null {
  const t = text.trim();
  const share = SHARE.exec(decode(t));
  if (share) return { ids: [...new Set(share[1].replace(/\s+/g, '').toLowerCase().split('~').filter(Boolean))] };
  if (!/^https?:\/\/\S+$/i.test(t)) return null;
  // A file in the homebrew repo is the same book as the one in the index, whichever address was copied.
  const repo = /^https?:\/\/(?:raw\.githubusercontent\.com\/TheGiddyLimit\/homebrew|github\.com\/TheGiddyLimit\/homebrew\/(?:blob|raw))\/(?:refs\/heads\/)?(?:master|main)\/([^?#]+)/i.exec(t);
  if (repo) return { entry: decode(repo[1]) };
  // Other GitHub pages: the file itself rather than the page around it.
  return { entry: t.replace(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//i, `${GITHUB}$1/`) };
}

/** The books in a share link (each once), those with character content first, and how many ids aren't in the collection. */
export function shareLinkBooks(index: BrewIndex, ids: string[]): { books: BrewBook[]; missing: number } {
  const entries = new Set<string>();
  let missing = 0;
  for (const id of ids) {
    const entry = index.bySource.get(id);
    if (entry) entries.add(entry);
    else missing++;
  }
  const books = [...entries].map((e) => index.byEntry.get(e)!);
  return { books: [...books.filter((b) => b.usable), ...books.filter((b) => !b.usable)], missing };
}

export interface BrewContents {
  title: string;
  publisher: string;
  abbreviation: string;
  /** "2014", "2024" or "2014 & 2024"; empty when the file doesn't say. */
  rules: string;
  cover?: string;
  usable: boolean;
  /** `names` is left out for long lists of small things (options, items), which only get a count. */
  sections: { label: string; count: number; names?: string[] }[];
}

const SECTIONS: { props: string[]; one: string; many: string; countOnly?: boolean }[] = [
  { props: ['class'], one: 'Class', many: 'Classes' },
  { props: ['subclass'], one: 'Subclass', many: 'Subclasses' },
  { props: ['race'], one: 'Species', many: 'Species' },
  { props: ['subrace'], one: 'Subrace', many: 'Subraces' },
  { props: ['background'], one: 'Background', many: 'Backgrounds' },
  { props: ['feat'], one: 'Feat', many: 'Feats' },
  { props: ['spell'], one: 'Spell', many: 'Spells' },
  { props: ['optionalfeature'], one: 'Class option', many: 'Class options', countOnly: true },
  { props: ['item', 'baseitem', 'magicvariant'], one: 'Item', many: 'Items', countOnly: true },
  { props: ['beast'], one: 'Beast', many: 'Beasts', countOnly: true },
];

function contentSections(json: any): BrewContents['sections'] {
  return SECTIONS.flatMap((s) => {
    const list = [...new Set(s.props.flatMap((p) => (Array.isArray(json?.[p]) ? json[p] : [])).map((e: any) => e?.name).filter((n: unknown): n is string => typeof n === 'string' && !!n))].sort((a, b) => a.localeCompare(b));
    return list.length ? [{ label: list.length === 1 ? s.one : s.many, count: list.length, ...(s.countOnly ? {} : { names: list }) }] : [];
  });
}

/** What the loaded data has from one book, listed like a homebrew file's contents. */
export function bookSections(data: GameData, source: string): BrewContents['sections'] {
  const from = (list: any[]) => list.filter((e) => e.source === source);
  return contentSections({
    class: from(data.classes),
    subclass: from(data.classes.flatMap((c) => c.subclasses ?? [])),
    race: from(data.races),
    subrace: from(data.races.flatMap((r) => r.subraces ?? [])),
    background: from(data.backgrounds),
    feat: from(data.feats).filter((f) => !f._isVersion),
    spell: from(data.spells),
    optionalfeature: from(data.optionalFeatures),
    item: from([...data.items, ...data.magicItems, ...data.magicVariants]),
    // Only 2024 characters get their beasts from the books that are on (see makeView).
    beast: from(data.beasts).filter((b) => b.edition === 'one' && b.cr),
  });
}

export function brewContents(json: any, entry: string): BrewContents {
  const sources: any[] = json?._meta?.sources ?? [];
  const label = homebrewLabel(entry);
  const names = sources.map((s) => String(s?.full ?? ''));
  const years = ['2014', '2024'].filter((y) => names.some((n) => n.includes(`(${y})`)));
  const edition = json?._meta?.edition;
  const cover = [...(json?.book ?? []), ...(json?.adventure ?? [])].map((b) => b?.cover?.url ?? b?.coverUrl).find((u) => typeof u === 'string');
  return {
    title: bookTitle(names, label),
    publisher: publisherOf(entry) || (sources[0]?.authors ?? []).slice(0, 3).join(', '),
    abbreviation: sources[0]?.abbreviation ?? '',
    rules: years.length ? years.join(' & ') : edition === 'one' ? '2024' : edition === 'classic' ? '2014' : '',
    cover: cover?.startsWith(GITHUB) ? cover : undefined,
    usable: isHomebrewJson(json),
    sections: contentSections(json),
  };
}

export async function loadBrewContents(entry: string, upload?: unknown): Promise<BrewContents> {
  if (isUploadedBrew(entry)) {
    if (!upload) throw new Error('Upload this file again.');
    return brewContents(upload, entry);
  }
  return brewContents(await fetchJson(homebrewUrl(entry)), entry);
}

/** Puts books of one series ("Grim Hollow: …") under a heading, with the series left out of their titles. Loose books come first. */
export function groupBySeries<T extends { title: string }>(books: T[]): { series: string | null; books: { book: T; name: string }[] }[] {
  const candidates = (title: string) => {
    const i = title.indexOf(': ');
    return [...new Set([bare(title), ...(i > 0 ? [title.slice(0, i), bare(title.slice(i + 2))] : [])])];
  };
  const counts = new Map<string, number>();
  for (const b of books) for (const c of candidates(b.title)) counts.set(c, (counts.get(c) ?? 0) + 1);
  const loose: { book: T; name: string }[] = [];
  const series = new Map<string, { book: T; name: string }[]>();
  for (const book of books) {
    const best = candidates(book.title).sort((a, b) => counts.get(b)! - counts.get(a)!)[0];
    if (counts.get(best)! < 2) {
      loose.push({ book, name: book.title });
      continue;
    }
    let name = book.title;
    if (name.startsWith(`${best}: `)) name = name.slice(best.length + 2).replace(/^The /, '');
    else if (bare(name).endsWith(`: ${best}`)) name = name.slice(0, name.indexOf(': '));
    series.set(best, [...(series.get(best) ?? []), { book, name }]);
  }
  return [...(loose.length ? [{ series: null, books: loose }] : []), ...[...series].map(([s, list]) => ({ series: s, books: list }))];
}
