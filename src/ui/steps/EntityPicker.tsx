import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { type Any, refOf } from '../../data/util';
import { Art, type ArtRef, initials } from '../Art';
import { useApp } from '../context';
import { Sheet, useIsPhone, useMedia } from './ClassSheet';
import { sourceAbbr, sourceName, useEntityFilter } from './common';

/** Search box and book chips above a grid of cards. */
export function SearchHead({ f, total, noun }: { f: ReturnType<typeof useEntityFilter>; total: number; noun: string }) {
  const { view } = useApp();
  return (
    <div className="find">
      <input className="input" type="search" placeholder={`Search ${total} ${noun}…`} value={f.q} onChange={(e) => f.setQ(e.target.value)} aria-label={`Search ${noun}`} />
      {f.sources.length > 1 && (
        <div className="chips">
          <button className={`chip ${!f.src ? 'on' : ''}`} onClick={() => f.setSrc('')}>
            All
          </button>
          {f.sources.map((s) => (
            <button key={s} className={`chip ${f.src === s ? 'on' : ''}`} onClick={() => f.setSrc(f.src === s ? '' : s)} title={sourceName(view, s)}>
              {sourceAbbr(view, s)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Cards to pick from: click one to read it (popup on laptops/PCs, slide-up sheet on phones), then Choose. */
export function EntityPicker({
  list,
  noun,
  plural = noun,
  current,
  onPick,
  onCancel,
  art,
  sub,
  body,
  mini,
  story,
}: {
  list: Any[];
  /** "species", "background" */
  noun: 'species' | 'background';
  plural?: string;
  current?: string;
  onPick: (ref: string) => void;
  onCancel?: () => void;
  art: (e: Any) => ArtRef | undefined;
  /** A short line under the card's name. */
  sub: (e: Any) => string;
  /** What the popup shows. */
  body: (e: Any) => ReactNode;
  /** A short line beside the name in the phone sheet's footer. */
  mini?: (e: Any) => string;
  /** On phones, lists everything as a contents page whose rows open in place to this text (instead of cards and a sheet). */
  story?: (e: Any) => ReactNode;
}) {
  const { view, ui } = useApp();
  const f = useEntityFilter(list);
  const phone = useIsPhone();
  const narrow = useMedia('(max-width: 760px)');
  const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const [focus, setFocus] = useState<string | undefined>(() => current ?? (list[0] ? refOf(list[0]) : undefined));
  const [sheetOpen, setSheetOpen] = useState(false);
  const item = focus ? list.find((e) => same(refOf(e), focus)) : undefined;
  const refs = f.filtered.map(refOf);
  const at = focus ? refs.findIndex((r) => same(r, focus)) : -1;
  const isCurrent = same(focus, current);
  const button = item && (
    <button className="btn" disabled={isCurrent} onClick={() => onPick(refOf(item))}>
      {isCurrent ? `Your current ${noun}` : `Choose ${item.name}`}
    </button>
  );
  const now = list.find((e) => same(refOf(e), current));
  const head = (
    <div className="sp-head">
      <div className="cp-top">
        <h1>Choose your {noun}</h1>
        {onCancel && current && (
          <button className="btn secondary sm" onClick={onCancel}>
            Keep {now?.name ?? 'current'}
          </button>
        )}
      </div>
      <SearchHead f={f} total={list.length} noun={plural} />
    </div>
  );
  if (story && narrow)
    return (
      <div className={`cp wide of-${noun}`}>
        {head}
        <ContentsPage list={f.filtered} current={current} art={art} sub={(e) => [sourceAbbr(view, e.source), sub(e)].filter(Boolean).join(' · ')} story={story} onPick={(ref) => (same(ref, current) && onCancel ? onCancel() : onPick(ref))} />
      </div>
    );
  return (
    <div className={`cp wide of-${noun}`}>
      {head}
      <div className="class-grid">
        {f.filtered.map((e) => {
          const ref = refOf(e);
          return (
            <button
              key={ref}
              className={`pick ${same(ref, current) ? 'have' : ''} ${same(focus, ref) ? 'on' : ''}`}
              aria-pressed={same(focus, ref)}
              onClick={() => {
                setFocus(ref);
                setSheetOpen(true);
              }}
            >
              <Art art={art(e)} show={ui.showArt} mono={initials(e.name)} />
              <div className="b">
                <b>{e.name}</b>
                <small>
                  {sourceAbbr(view, e.source)}
                  {sub(e) && ` · ${sub(e)}`}
                </small>
                {same(ref, current) && <div className="req ok">current {noun}</div>}
              </div>
            </button>
          );
        })}
        {!f.filtered.length && (
          <p className="muted small" style={{ gridColumn: '1 / -1' }}>
            Nothing matches. Enable more books in Settings.
          </p>
        )}
      </div>
      {sheetOpen && item && (
        <Sheet
          popup={!phone}
          kind={noun}
          art={art(item)}
          eyebrow={sourceName(view, item.source)}
          title={item.name}
          pos={at >= 0 ? { i: at, n: refs.length } : undefined}
          onPrev={at > 0 ? () => setFocus(refs[at - 1]) : undefined}
          onNext={at >= 0 && at < refs.length - 1 ? () => setFocus(refs[at + 1]) : undefined}
          prev={f.filtered[at - 1]?.name}
          next={f.filtered[at + 1]?.name}
          onClose={() => setSheetOpen(false)}
          footer={
            phone ? (
              <>
                <div className="mini">
                  <b>{item.name}</b>
                  {mini?.(item) ?? sub(item)}
                </div>
                {button}
              </>
            ) : (
              button
            )
          }
        >
          {body(item)}
        </Sheet>
      )}
    </div>
  );
}

/** Phones: one row per entry with its painting at the right; a row opens in place, with Choose beside the painting. */
function ContentsPage({ list, current, art, sub, story, onPick }: { list: Any[]; current?: string; art: (e: Any) => ArtRef | undefined; sub: (e: Any) => string; story: (e: Any) => ReactNode; onPick: (ref: string) => void }) {
  const { ui } = useApp();
  const [open, setOpen] = useState<string>();
  // The row that just closed keeps its text while it folds away.
  const [closing, setClosing] = useState<string>();
  const root = useRef<HTMLUListElement>(null);
  const from = useRef<number | undefined>(undefined);
  // While rows fold and unfold, the one you tapped glides to a good reading height instead of being pushed around.
  useLayoutEffect(() => {
    const row = root.current?.querySelector<HTMLElement>('.ct.open');
    if (!row || from.current === undefined) return;
    const start = from.current;
    from.current = undefined;
    const bar = document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? 0;
    const end = Math.max(bar + 6, Math.min(start, innerHeight * 0.22));
    const t0 = performance.now();
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 340;
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const want = start + (end - start) * (1 - (1 - k) ** 3);
      scrollBy({ top: row.getBoundingClientRect().top - want, behavior: 'instant' });
      if (k < 1) id = requestAnimationFrame(step);
    };
    step(t0);
    return () => cancelAnimationFrame(id);
  }, [open]);
  return (
    <ul className="contents" ref={root}>
      {list.map((e) => {
        const ref = refOf(e);
        const on = open === ref;
        const mine = !!current && ref.toLowerCase() === current.toLowerCase();
        return (
          <li key={ref} className={`ct ${on ? 'open' : ''} ${mine ? 'have' : ''}`}>
            <div className="ct-hd">
              <Art className="ct-art" art={art(e)} show={ui.showArt} />
              <button
                className="ct-nm"
                aria-expanded={on}
                onClick={(ev) => {
                  from.current = ev.currentTarget.closest('li')!.getBoundingClientRect().top;
                  setClosing(open);
                  setOpen(on ? undefined : ref);
                }}
              >
                <b>{e.name}</b>
                <small>{sub(e)}</small>
              </button>
              <button className="btn sm" onClick={() => onPick(ref)} tabIndex={on ? 0 : -1}>
                {mine ? 'Keep' : 'Choose'}
                <span className="vh"> {e.name}</span>
              </button>
            </div>
            <div className="fold">
              <div className="ct-tx">{(on || closing === ref) && story(e)}</div>
            </div>
          </li>
        );
      })}
      {!list.length && <li className="none">Nothing matches. Enable more books in Settings.</li>}
    </ul>
  );
}
