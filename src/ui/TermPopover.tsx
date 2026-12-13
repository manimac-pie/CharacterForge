/**
 * The popover for linked words in book text: click "Short Rest" and its rule opens under the word.
 * Words inside it open in the same card, with a way back. On phones it's a sheet from the bottom.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { OptionMeta } from './Choice';
import { useApp } from './context';
import { Entries } from './Entries';
import { sourceName } from './steps/common';
import { useIsPhone } from './steps/ClassSheet';
import { TERM_KINDS, type Term, onTerm, termEntity } from './terms';

const W = 360;

export function TermPopover() {
  const { view } = useApp();
  const phone = useIsPhone();
  const [trail, setTrail] = useState<Term[]>([]);
  const anchor = useRef<HTMLElement | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const mark = (on: boolean) => anchor.current?.classList.toggle('open', on);
  const close = useCallback(() => {
    mark(false);
    setTrail([]);
  }, []);

  useEffect(() => {
    onTerm((t, el) => {
      if (el.closest('.term-pop')) return setTrail((tr) => [...tr, t]);
      const same = anchor.current === el;
      mark(false);
      anchor.current = el;
      setTrail((tr) => {
        const off = same && tr.length > 0;
        el.classList.toggle('open', !off);
        return off ? [] : [t];
      });
    });
    return () => onTerm(undefined);
  }, []);

  // Under the word, or above it when there's no room; it follows the word as the page scrolls.
  const place = useCallback(() => {
    const p = pop.current;
    const a = anchor.current;
    if (!p || phone) return;
    if (!a?.isConnected) return close();
    const r = a.getBoundingClientRect();
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
    const below = innerHeight - r.bottom > h + 16 || r.top < h + 16;
    p.style.left = `${left}px`;
    p.style.top = `${below ? r.bottom + 9 : r.top - 9 - h}px`;
    p.classList.toggle('up', !below);
    p.style.setProperty('--arrow', `${Math.max(14, Math.min(r.left + r.width / 2 - left, w - 14))}px`);
  }, [phone, close]);

  const open = trail.length > 0;
  useLayoutEffect(() => {
    if (!open) return;
    place();
    body.current?.scrollTo({ top: 0 });
  });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest('.term-pop') && !t.closest('.ref')) close();
    };
    // Esc closes this before any popup it sits on.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      anchor.current?.focus();
      close();
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place, close]);

  const cur = trail[trail.length - 1];
  const e = cur && termEntity(view, cur);
  if (!cur || !e) return null;
  const kind = cur.tag === 'spell' ? (e.level === 0 ? 'Cantrip' : `Level ${e.level} spell`) : TERM_KINDS[cur.tag];
  const card = (
    <div ref={pop} className={`term-pop ${phone ? 'as-sheet' : ''}`} role="dialog" aria-label={e.name} style={phone ? undefined : { width: Math.min(W, innerWidth - 16) }}>
      {phone ? <div className="grab" /> : <span className="arrow" />}
      <div className="tp-head">
        {trail.length > 1 && (
          <button className="tp-btn" onClick={() => setTrail((tr) => tr.slice(0, -1))} aria-label="Back">
            ‹
          </button>
        )}
        <div className="t">
          <div className="tp-eyebrow">
            {kind} · {sourceName(view, e.source)}
            {e.page ? ` p. ${e.page}` : ''}
          </div>
          <div className="tp-name">{e.name}</div>
        </div>
        <button className="tp-btn" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      {trail.length > 1 && (
        <div className="tp-trail">
          {trail.map((t, i) =>
            i < trail.length - 1 ? (
              <span key={i}>
                <button onClick={() => setTrail((tr) => tr.slice(0, i + 1))}>{termEntity(view, t)?.name ?? t.name}</button> ›{' '}
              </span>
            ) : (
              <b key={i}>{e.name}</b>
            ),
          )}
        </div>
      )}
      <div className="tp-body entries" ref={body}>
        {cur.tag === 'spell' && <OptionMeta e={e} />}
        <Entries entries={e.entries} view={view} />
        {e.entriesHigherLevel && <Entries entries={e.entriesHigherLevel} view={view} />}
      </div>
    </div>
  );
  return createPortal(
    phone ? (
      <>
        <div className="term-shade" onClick={close} />
        {card}
      </>
    ) : (
      card
    ),
    document.querySelector('.app') ?? document.body,
  );
}
