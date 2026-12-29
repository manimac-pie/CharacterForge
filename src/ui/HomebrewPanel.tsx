/* eslint-disable @typescript-eslint/no-explicit-any */
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type BrewBook, type BrewContents, type BrewIndex, groupBySeries, loadBrewContents, loadBrewIndex, parseBrewLink, searchBrews, shareLinkBooks } from '../data/homebrew';
import { homebrewLabel, isHomebrewJson, isUploadedBrew, uploadedBrewEntry } from '../data/loader';
import { APP_ID } from '../model/character';
import { Art } from './Art';
import { Popup } from './Popup';
import { useIsPhone } from './steps/ClassSheet';

/** Reads uploaded files: the homebrew ones become entries (with their contents), the rest become messages. */
async function readUploads(files: File[]): Promise<{ added: Record<string, unknown>; errors: string[] }> {
  const added: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const f of files) {
    const text = await f.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      errors.push(`${f.name} isn’t valid JSON.`);
      continue;
    }
    if (json?.app === APP_ID) errors.push(`${f.name} is a character, not homebrew. Open it with Upload in the top bar.`);
    else if (!isHomebrewJson(json)) errors.push(`${f.name} has nothing a character can use (species, classes, backgrounds, feats, spells or items).`);
    else added[uploadedBrewEntry(f.name, text)] = json;
  }
  return { added, errors };
}

/** The homebrew index, or null until it's loaded. */
export function useBrewIndex(): { index: BrewIndex | null; error: string | null; retry: () => void } {
  const [index, setIndex] = useState<BrewIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let off = false;
    setError(null);
    loadBrewIndex()
      .then((i) => !off && setIndex(i))
      .catch((e) => !off && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      off = true;
    };
  }, [tries]);
  return { index, error, retry: () => setTries((n) => n + 1) };
}

/** What's known of a book: from the index, from its contents once opened, or just its file name. */
export function brewBook(entry: string, index: BrewIndex | null, contents?: BrewContents): BrewBook {
  const known = index?.byEntry.get(entry);
  if (known) return known;
  const title = contents?.title ?? homebrewLabel(entry);
  return { entry, title, publisher: contents?.publisher ?? '', abbreviation: contents?.abbreviation ?? '', usable: contents?.usable ?? true, search: '' };
}

/** The contents of the given books, loaded as needed. An Error means the file couldn't be opened. */
export function useBrewContents(entries: string[], uploads: Record<string, unknown> | undefined) {
  const [found, setFound] = useState<Record<string, BrewContents | Error>>({});
  const asked = useRef(new Set<string>());
  const files = useRef(uploads);
  files.current = uploads;
  const load = (entry: string) => {
    asked.current.add(entry);
    loadBrewContents(entry, files.current?.[entry])
      .catch((e) => (e instanceof Error ? e : new Error(String(e))))
      .then((r) => setFound((p) => ({ ...p, [entry]: r })));
  };
  const key = entries.join('\n');
  useEffect(() => {
    for (const e of key.split('\n')) if (e && !asked.current.has(e)) load(e);
  }, [key]);
  const retry = (entry: string) => {
    setFound((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== entry)));
    load(entry);
  };
  return { found, retry };
}

export const Tick = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => (
  <button className={`hb-tick ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}>
    ✓
  </button>
);

/** One kind of content: its heading, count and names (the first few of a long list). */
function Section({ label, count, names }: BrewContents['sections'][number]) {
  const [all, setAll] = useState(false);
  const short = names && names.length > 20 && !all;
  return (
    <div className="hb-sec">
      <h3>
        {label} <span>{count}</span>
      </h3>
      {names && (
        <p>
          {(short ? names.slice(0, 16) : names).join(', ')}
          {short && (
            <>
              {' '}
              <button className="link" onClick={() => setAll(true)}>
                and {names.length - 16} more
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** A book's own page: its cover and title, a button to add or remove it, and what's in it. */
export function BookPage({ cover, title, about, action, on, onAction, children }: { cover: ReactNode; title: string; about: string; action?: string; on: boolean; onAction: () => void; children: ReactNode }) {
  return (
    <div className="hb-reader">
      <div className="hb-book">
        {cover}
        <div>
          <h2>{title}</h2>
          <p className="muted">{about}</p>
          {action && (
            <button className={`btn ${on ? 'secondary' : ''}`} onClick={onAction}>
              {action}
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

export const BookSections = ({ sections }: { sections: BrewContents['sections'] }) =>
  sections.length ? sections.map((s) => <Section key={s.label} {...s} />) : <p className="muted">Nothing for characters</p>;

interface Props {
  homebrew: string[];
  files: Record<string, unknown> | undefined;
  /** `uploads`: the contents of newly uploaded files, by their entry in the list. */
  onChange: (list: string[], uploads?: Record<string, unknown>) => void;
  /** Loads the homebrew again after a file that failed can be opened. */
  onReload: () => void;
  onClose: () => void;
  loading: boolean;
  /** Entries whose file couldn't be loaded. */
  failed: string[];
  /** Open on this entry (one that failed). */
  start?: string;
  showArt: boolean;
}

/** The homebrew popup: a list to tick on the left, what the chosen book contains on the right (its own page on phones). */
export function HomebrewPopup({ homebrew, files, onChange, onReload, onClose, loading, failed, start, showArt }: Props) {
  const phone = useIsPhone();
  const { index, error: indexError, retry: retryIndex } = useBrewIndex();
  // A share link saved as if it were a file (older versions did that) opens as the link it is.
  const startLink = start && 'ids' in (parseBrewLink(start) ?? {}) ? start : '';
  const [q, setQ] = useState(startLink);
  const replaces = useRef(startLink);
  const [shown, setShown] = useState(homebrew);
  const [sel, setSel] = useState<string | null>(start && !startLink ? start : null);
  const [reading, setReading] = useState(!!start && !startLink);
  // Books ticked in a pasted link. None are to begin with.
  const [ticked, setTicked] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  // Uploads taken off the list are kept until the popup closes, so they can be ticked again.
  const kept = useRef<Record<string, unknown>>({});
  Object.assign(kept.current, files);

  const link = useMemo(() => parseBrewLink(q), [q]);
  const share = useMemo(() => (link && 'ids' in link && index ? shareLinkBooks(index, link.ids) : null), [link, index]);
  const single = link && 'entry' in link ? link.entry : null;
  const mode = link ? 'link' : q.trim().length > 1 ? 'search' : 'added';
  const results = useMemo(() => (mode === 'search' && index ? searchBrews(index, q) : []), [mode, index, q]);

  // Books that were just unticked stay in the list, so a slip is easily undone.
  const addedList = [...shown, ...homebrew.filter((e) => !shown.includes(e))];
  const outside = addedList.filter((e) => !index?.byEntry.has(e));
  const [asked, setAsked] = useState<string[]>([]);
  // Titles of files outside the index come from the files themselves; other books are read when they're opened.
  const { found, retry } = useBrewContents([...(mode === 'added' ? outside : []), ...(single ? [single] : []), ...asked], kept.current);
  const contentsOf = (entry: string) => (found[entry] instanceof Error ? undefined : (found[entry] as BrewContents | undefined));
  const book = (entry: string) => brewBook(entry, index, contentsOf(entry));

  const singleState = single ? found[single] : undefined;
  const badLink = singleState instanceof Error || (singleState && !singleState.usable);
  const books = share ? share.books : single ? (singleState && !badLink ? [book(single)] : []) : mode === 'search' ? results : addedList.map(book);
  const groups = groupBySeries(books);
  const current = books.find((b) => b.entry === sel) ?? groups[0]?.books[0].book;
  const currentEntry = current?.entry;
  // On phones a book is only read once its page is opened.
  const showReader = !!currentEntry && (!phone || reading);
  useEffect(() => {
    if (showReader && currentEntry) setAsked((p) => (p.includes(currentEntry) ? p : [...p, currentEntry]));
  }, [showReader, currentEntry]);

  const picks = mode === 'link' ? books.filter((b) => b.usable && ticked.includes(b.entry)).map((b) => b.entry) : [];
  const isOn = (entry: string) => (mode === 'link' ? picks : homebrew).includes(entry);
  const toggle = (entry: string) => {
    if (mode === 'link') setTicked((p) => (p.includes(entry) ? p.filter((x) => x !== entry) : [...p, entry]));
    else if (homebrew.includes(entry)) onChange(homebrew.filter((x) => x !== entry));
    else onChange([...homebrew, entry], isUploadedBrew(entry) && kept.current[entry] ? { [entry]: kept.current[entry] } : undefined);
  };
  const search = (text: string) => {
    setQ(text);
    setReading(false);
    setTicked([]);
    setUploadErrors([]);
    setShown(homebrew);
  };
  const addPicks = () => {
    const list = [...new Set([...homebrew.filter((e) => e !== replaces.current), ...picks])];
    if (picks.some((e) => failed.includes(e))) onReload();
    replaces.current = '';
    onChange(list);
    search('');
    setShown(list);
  };
  const upload = async (picked: File[]) => {
    const { added, errors } = await readUploads(picked);
    const fresh = Object.keys(added);
    if (fresh.length) {
      Object.assign(kept.current, added);
      // A file uploaded again replaces the one with the same name.
      const names = new Set(fresh.map(homebrewLabel));
      const list = [...homebrew.filter((e) => !(isUploadedBrew(e) && names.has(homebrewLabel(e)))), ...fresh];
      if (fresh.some((e) => failed.includes(e))) onReload();
      onChange(list, added);
      search('');
      setShown(list);
      setSel(fresh[0]);
      fresh.forEach((e) => found[e] instanceof Error && retry(e));
    }
    setUploadErrors(errors);
  };

  const cover = (b: BrewBook, small?: boolean) => {
    const url = contentsOf(b.entry)?.cover ?? index?.covers[b.entry];
    return <Art key={b.entry} className={`hb-cover ${small ? 'sm' : ''}`} art={url ? { url } : undefined} show={showArt} mono={small ? b.abbreviation || b.title.slice(0, 3) : b.title} />;
  };
  const tryAgain = (entry: string) => {
    retry(entry);
    if (failed.includes(entry)) onReload();
  };

  const reader = (b: BrewBook) => {
    const c = found[b.entry];
    const on = isOn(b.entry);
    const read = c && !(c instanceof Error) ? c : null;
    const publisher = b.publisher || read?.publisher;
    return (
      <BookPage
        key={b.entry}
        cover={cover(b)}
        title={b.title}
        about={[isUploadedBrew(b.entry) && 'Uploaded file', publisher, read?.rules && `${read.rules} rules`].filter(Boolean).join(' · ')}
        action={b.usable || on ? (mode === 'link' ? (on ? 'Leave out' : 'Include') : on ? 'Remove' : 'Add') : undefined}
        on={on}
        onAction={() => toggle(b.entry)}
      >
        {c instanceof Error ? (
          <div className="hb-bad">
            <b>{isUploadedBrew(b.entry) ? 'This file isn’t saved with the character' : 'This book couldn’t be opened'}</b>
            <button className="btn secondary" onClick={() => (isUploadedBrew(b.entry) ? fileInput.current?.click() : tryAgain(b.entry))}>
              {isUploadedBrew(b.entry) ? 'Upload it again' : 'Try again'}
            </button>
          </div>
        ) : read ? (
          <BookSections sections={read.sections} />
        ) : (
          <p className="muted">Loading…</p>
        )}
      </BookPage>
    );
  };

  const message = (title: string, detail?: string | null, again?: () => void) => (
    <div className="hb-msg">
      <b>{title}</b>
      {detail && <span className="hb-url">{detail}</span>}
      {again && (
        <button className="btn secondary" onClick={again}>
          Try again
        </button>
      )}
    </div>
  );
  const needsIndex = mode === 'search' || (link && 'ids' in link);
  const empty = () => {
    if (needsIndex && indexError) return message('The homebrew list couldn’t be loaded', null, retryIndex);
    if (needsIndex && !index) return message('Loading…');
    if (single && singleState instanceof Error) return message('This link couldn’t be opened', q.trim(), () => tryAgain(single));
    if (single && badLink) return message('This file has nothing for characters', q.trim());
    if (single) return message('Loading…');
    if (share) return message('None of the books in this link were found');
    return message(mode === 'search' ? `No books match “${q.trim()}”` : 'No homebrew yet');
  };

  const onPage = phone && reading && !!current;
  // Back from a book's page, the list is where you left it.
  const place = useRef({ mode, top: 0 });
  if (place.current.mode !== mode) place.current = { mode, top: 0 };
  const listRef = useCallback((el: HTMLDivElement | null) => {
    if (el) el.scrollTop = place.current.top;
  }, []);
  return (
    <Popup
      title="Homebrew"
      className="hb-pop"
      bare
      onClose={onClose}
      onBack={onPage ? () => setReading(false) : undefined}
      foot={
        mode === 'link' ? (
          <>
            <button className="btn secondary" onClick={() => search('')}>
              Cancel
            </button>
            <button className="btn" disabled={!picks.length} onClick={addPicks}>
              {picks.length ? `Add ${picks.length} book${picks.length === 1 ? '' : 's'}` : 'Add'}
            </button>
          </>
        ) : (
          <>
            {loading && <span className="small muted">Loading…</span>}
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </>
        )
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = '';
          if (picked.length) upload(picked);
        }}
      />
      {onPage ? (
        <div className="hb-pane hb-read">{reader(current)}</div>
      ) : (
        <>
          <div className="hb-find">
            <div className="in">
              <input className="input" value={q} onChange={(e) => search(e.target.value)} placeholder="Search or paste a link" aria-label="Search or paste a link" autoComplete="off" autoCapitalize="off" spellCheck={false} />
              {q && (
                <button onClick={() => search('')} aria-label="Clear">
                  ✕
                </button>
              )}
            </div>
            <button className="btn secondary" onClick={() => fileInput.current?.click()}>
              Upload
            </button>
          </div>
          {uploadErrors.length > 0 && (
            <div className="hb-errs" role="alert">
              {uploadErrors.map((m) => (
                <div key={m}>{m}</div>
              ))}
            </div>
          )}
          {!books.length ? (
            <div className="hb-pane hb-list">{empty()}</div>
          ) : (
            <div className="hb-two">
              <div className="hb-pane hb-list" key={mode} ref={listRef} onScroll={(e) => (place.current.top = e.currentTarget.scrollTop)}>
                {share && (
                  <div className="hb-sum">
                    <span>
                      {books.length} book{books.length === 1 ? '' : 's'} in this link
                      {share.missing > 0 && <span className="muted"> · {share.missing} not found</span>}
                    </span>
                    {books.filter((b) => b.usable).length > 1 && (
                      <button className="link" onClick={() => setTicked(picks.length ? [] : books.map((b) => b.entry))}>
                        {picks.length ? 'Deselect all' : 'Select all'}
                      </button>
                    )}
                  </div>
                )}
                {groups.map((g) => (
                  <section key={g.series ?? ''}>
                    {g.series && <h3 className="hb-series">{g.series}</h3>}
                    {g.books.map(({ book: b, name }) => {
                      const bad = mode === 'added' && homebrew.includes(b.entry) && failed.includes(b.entry);
                      return (
                        <div key={b.entry} className={`hb-row ${!phone && b.entry === currentEntry ? 'sel' : ''} ${b.usable ? '' : 'dead'}`}>
                          {b.usable || isOn(b.entry) ? <Tick on={isOn(b.entry)} label={b.title} onClick={() => toggle(b.entry)} /> : <span className="hb-tick none" />}
                          <button
                            className="nm"
                            aria-current={!phone && b.entry === currentEntry ? true : undefined}
                            onClick={() => {
                              setSel(b.entry);
                              setReading(true);
                            }}
                          >
                            {cover(b, true)}
                            <span>
                              {name}
                              {bad && <small>Couldn’t be opened</small>}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
              {!phone && current && <div className="hb-pane hb-read">{reader(current)}</div>}
            </div>
          )}
        </>
      )}
    </Popup>
  );
}
