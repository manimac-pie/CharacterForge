import { type ReactNode, useState } from 'react';
import { type Any, refOf } from '../../data/util';
import { Art, type ArtRef, initials } from '../Art';
import { useApp } from '../context';
import { Sheet, useIsPhone } from './ClassSheet';
import { sourceAbbr, sourceName, useEntityFilter } from './common';

/** Search box and book chips above a grid of cards. */
export function SearchHead({ f, total, noun }: { f: ReturnType<typeof useEntityFilter>; total: number; noun: string }) {
  const { view } = useApp();
  return (
    <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
      <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={`Search ${total} ${noun}…`} value={f.q} onChange={(e) => f.setQ(e.target.value)} aria-label={`Search ${noun}`} />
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
}: {
  list: Any[];
  /** "species", "background" */
  noun: string;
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
}) {
  const { view, ui } = useApp();
  const f = useEntityFilter(list);
  const phone = useIsPhone();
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
  return (
    <div className="panel cp wide">
      <div className="pad sp-head">
        <div className="row wrap" style={{ gap: 10 }}>
          <h3>Choose your {noun}</h3>
          <div className="spacer" />
          {onCancel && current && (
            <button className="btn secondary sm" onClick={onCancel}>
              Keep {list.find((e) => same(refOf(e), current))?.name ?? 'current'}
            </button>
          )}
        </div>
        <SearchHead f={f} total={list.length} noun={plural} />
      </div>
      <div className="class-grid">
        {f.filtered.map((e) => {
          const ref = refOf(e);
          return (
            <button
              key={ref}
              className={`pick ${same(focus, ref) ? 'on' : ''}`}
              aria-pressed={same(focus, ref)}
              onClick={() => {
                setFocus(ref);
                setSheetOpen(true);
              }}
            >
              <Art art={art(e)} show={ui.showArt} mono={initials(e.name)} />
              <div className="b">
                <b>{e.name}</b>
                <div className="xs muted">
                  {sourceAbbr(view, e.source)}
                  {sub(e) && ` · ${sub(e)}`}
                </div>
                {same(ref, current) && <div className="req ok">● current {noun}</div>}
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
          art={art(item)}
          eyebrow={sourceName(view, item.source)}
          title={item.name}
          pos={at >= 0 ? { i: at, n: refs.length } : undefined}
          onPrev={at > 0 ? () => setFocus(refs[at - 1]) : undefined}
          onNext={at >= 0 && at < refs.length - 1 ? () => setFocus(refs[at + 1]) : undefined}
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
