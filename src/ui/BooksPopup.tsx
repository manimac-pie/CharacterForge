import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bookSections } from '../data/homebrew';
import type { GameData, SourceInfo } from '../data/loader';
import { Art, type ArtRef } from './Art';
import { BookPage, BookSections, Tick } from './HomebrewPanel';
import { Popup } from './Popup';
import { useIsPhone } from './steps/ClassSheet';

const GROUPS: { id: string; label: string; match: (g: string) => boolean }[] = [
  { id: 'core', label: 'Core', match: (g) => g === 'core' },
  { id: 'supplement', label: 'Supplements', match: (g) => g === 'supplement' || g === 'supplement-alt' },
  { id: 'setting', label: 'Campaign settings', match: (g) => g === 'setting' || g === 'setting-alt' },
  { id: 'adventure', label: 'Adventures', match: (g) => g === 'adventure' },
  { id: 'homebrew', label: 'Homebrew & third-party', match: (g) => g === 'homebrew' },
  { id: 'other', label: 'Other', match: () => true },
];
const LISTED = ['adventure', 'other', 'homebrew'];

const monthOf = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en', { month: 'long', year: 'numeric' });

interface Props {
  data: GameData;
  /** The books to choose from. */
  sources: SourceInfo[];
  /** Ids of the ones that are on. */
  on: string[];
  onToggle: (id: string) => void;
  coverOf: (src: SourceInfo) => ArtRef | undefined;
  showArt: boolean;
  /** "2 on · Core only · All · None" */
  links: ReactNode;
  onClose: () => void;
}

/** The books popup: covers to click on laptops/PCs, a list to tick on phones. A book's name opens a page with what's in it. */
export function BooksPopup({ data, sources, on, onToggle, coverOf, showArt, links, onClose }: Props) {
  const phone = useIsPhone();
  const [filter, setFilter] = useState('');
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState<SourceInfo | null>(null);
  const sections = useMemo(() => (page ? bookSections(data, page.id) : []), [data, page]);

  // The list stays in place under a book's page: same folds open, same spot when you come back.
  const list = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  const scroller = () => list.current?.closest('.sheet-body');
  const open = (src: SourceInfo) => {
    top.current = scroller()?.scrollTop ?? 0;
    setPage(src);
  };
  useLayoutEffect(() => {
    const el = scroller();
    if (el) el.scrollTop = page ? 0 : top.current;
  }, [page]);

  const placed = new Set<string>();
  const groups = GROUPS.map((g) => {
    const all = sources.filter((src) => !placed.has(src.id) && g.match(src.group));
    all.forEach((x) => placed.add(x.id));
    return { ...g, list: all.filter((x) => !filter || `${x.name} ${x.id}`.toLowerCase().includes(filter.toLowerCase())) };
  }).filter((g) => g.list.length);

  const cover = (src: SourceInfo, small?: boolean) => <Art className={`hb-cover ${small ? 'sm' : ''}`} art={coverOf(src)} show={showArt} mono={small ? (src.abbreviation ?? src.id) : src.name} />;

  const row = (src: SourceInfo) => (
    <div className="hb-row" key={src.id}>
      <Tick on={on.includes(src.id)} label={src.name} onClick={() => onToggle(src.id)} />
      <button className="nm" onClick={() => open(src)}>
        {phone && cover(src, true)}
        <span>
          {src.name} <i>{src.abbreviation ?? src.id}</i>
        </span>
      </button>
    </div>
  );

  const body = (g: (typeof groups)[number]) => {
    const listed = LISTED.includes(g.id);
    const short = listed && g.list.length > 12 && !filter;
    if (!phone && !listed)
      return (
        <div className="covers">
          {g.list.map((src) => {
            const picked = on.includes(src.id);
            return (
              <div key={src.id} className={`cover ${picked ? 'on' : ''}`}>
                <button className="im" onClick={() => onToggle(src.id)} aria-pressed={picked} aria-label={src.name} title={src.name}>
                  <Art art={coverOf(src)} show={showArt} mono={src.name} />
                </button>
                <button className="t" onClick={() => open(src)}>
                  {src.name} <span>{src.id}</span>
                </button>
              </div>
            );
          })}
        </div>
      );
    return (
      <>
        <div className="booklist">{(short && !showAll[g.id] ? g.list.slice(0, 12) : g.list).map(row)}</div>
        {short && (
          <button className="link" onClick={() => setShowAll({ ...showAll, [g.id]: !showAll[g.id] })}>
            {showAll[g.id] ? 'Show fewer' : `Show ${g.list.length - 12} more`}
          </button>
        )}
      </>
    );
  };

  return (
    <Popup
      title="Books"
      className="books-pop"
      onClose={onClose}
      onBack={page ? () => setPage(null) : undefined}
      foot={
        <>
          {links}
          <button className="btn" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      {page && (
        <BookPage
          cover={cover(page)}
          title={page.name}
          about={[page.abbreviation ?? page.id, page.published && monthOf(page.published)].filter(Boolean).join(' · ')}
          action={on.includes(page.id) ? 'Remove' : 'Add'}
          on={on.includes(page.id)}
          onAction={() => onToggle(page.id)}
        >
          <BookSections sections={sections} />
        </BookPage>
      )}
      <div ref={list} className={page ? 'hidden' : ''}>
        <input className="input ts-filter" placeholder="Search books…" aria-label="Search books" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus={!phone} />
        {groups.map((g) => {
          const picked = g.list.filter((x) => on.includes(x.id)).length;
          if (g.id === 'core' || g.id === 'homebrew')
            return (
              <div className="book-group" key={g.id}>
                <h4>{g.label}</h4>
                {body(g)}
              </div>
            );
          return (
            <details className="book-group" key={`${g.id}-${filter ? 'f' : ''}`} open={!!filter}>
              <summary>
                <h4>
                  {g.label} · {g.list.length}
                  {picked ? ` (${picked} on)` : ''}
                </h4>
              </summary>
              <div style={{ marginTop: 8 }}>{body(g)}</div>
            </details>
          );
        })}
        {!groups.length && <p className="muted">No books match “{filter.trim()}”</p>}
      </div>
    </Popup>
  );
}
