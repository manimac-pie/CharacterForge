/**
 * The subclass choice: a row of paintings side by side. Clicking one makes it wider and opens its book text underneath,
 * clicking it again closes it.
 * Once chosen, it's laid out like every other chosen thing (SubclassSide), with the level's features as its text.
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Any } from '../../data/util';
import { classLevel } from '../../model/levels';
import { Chosen } from '../Chosen';
import { useApp } from '../context';
import { Pic } from '../Pic';
import { subclassPic } from '../subclassArt';
import { SubclassBody, subclassParts } from './ClassSheet';
import { sourceName } from './common';

const keyOf = (x: Any) => `${x.name}|${x.source}`;

/**
 * Swaps the row for the chosen subclass, or back. Where the browser can, the painting glides to its new place
 * while the text around it changes (`.sub-morph` in index.css says what moves). Everything that shifts the page happens
 * inside the swap, so it's one movement.
 */
function morph(classRef: string, update: () => void) {
  const swap = () => {
    flushSync(update);
    // The page may get shorter; don't leave the reader further down than the level they were on.
    const level = document.querySelector(`[data-choice="${CSS.escape(`subclass:${classRef}`)}"]`)?.closest('.clv');
    if (level && level.getBoundingClientRect().top < 0) level.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return swap();
  const root = document.documentElement;
  root.classList.add('sub-morph');
  const change = document.startViewTransition(async () => {
    swap();
    // The painting is already loaded, but a new copy of it may need a moment before it can be drawn.
    const img = document.querySelector<HTMLImageElement>('.chz.part .chz-pic img, .scp-panel.cur img');
    await Promise.race([img?.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 200))]);
  });
  // A second change can start before the first is done; only the last one clears up.
  latest = change;
  void change.finished.finally(() => latest === change && root.classList.remove('sub-morph'));
}
let latest: ViewTransition | undefined;

export function SubclassPicker({ classRef, onDone }: { classRef: string; onDone: () => void }) {
  const { view, char, setChar, ui } = useApp();
  const cls = view.findClass(classRef);
  const current = char.classes.find((p) => p.ref === classRef)?.subclass;
  const [open, setOpen] = useState(current);
  const row = useRef<HTMLDivElement>(null);
  const options = useMemo(() => {
    if (!cls) return [];
    const subs = view.subclassesOf(cls);
    // A character can have a subclass from a book that's switched off.
    const kept = current && !subs.some((x) => keyOf(x) === current) ? (cls.subclasses ?? []).filter((x: Any) => keyOf(x) === current) : [];
    return [...kept, ...subs].map((sub: Any) => ({ key: keyOf(sub), sub, short: sub.shortName ?? sub.name, tagline: subclassParts(view, sub).tagline, pic: subclassPic(view, cls, sub) }));
  }, [view, cls, current]);
  // Where the row is too long for the screen it scrolls sideways: keep the open painting in sight, once it has its full width.
  const shown = useRef(false);
  useEffect(() => {
    const show = (behavior: ScrollBehavior) => {
      const el = row.current?.querySelector<HTMLElement>('.cur');
      if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2, behavior });
    };
    if (!shown.current) {
      shown.current = true;
      return show('instant');
    }
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => show(calm ? 'instant' : 'smooth'), calm ? 0 : 350);
    return () => clearTimeout(t);
  }, [open]);
  if (!cls) return null;

  const title = cls.subclassTitle ?? 'Subclass';
  const choose = (v: string | undefined) =>
    morph(classRef, () => {
      setChar((c) => ({ ...c, classes: c.classes.map((p) => (p.ref === classRef ? { ...p, subclass: v } : p)) }));
      onDone();
    });
  const o = options.find((x) => x.key === open);

  return (
    <div className="scp" data-choice={`subclass:${classRef}`}>
      {current && (
        <div className="scp-head">
          <h4>{title}</h4>
          <button className="link" onClick={() => morph(classRef, onDone)}>
            Cancel
          </button>
          <button className="link" onClick={() => choose(undefined)}>
            Clear choice
          </button>
        </div>
      )}
      {!options.length && <p className="muted small">No {title.toLowerCase()} options. Enable more books in Settings.</p>}
      <div className={`scp-row ${o ? 'open' : ''} ${ui.showArt ? '' : 'noart'}`} ref={row}>
        {options.map((x) => (
          <button
            key={x.key}
            className={`scp-panel ${x.key === open ? 'cur' : ''}`}
            aria-expanded={x.key === open}
            aria-label={x.sub.name}
            onClick={() => setOpen(x.key === open ? undefined : x.key)}
          >
            {ui.showArt && x.pic && <Pic pic={x.pic} />}
            <span className="cap">
              {x.short}
              {x.tagline && <small>{x.tagline}</small>}
            </span>
          </button>
        ))}
      </div>
      {o && (
        <div className="scp-under">
          <div className="scp-side">
            <div className="eyebrow">{sourceName(view, o.sub.source)}</div>
            <h2>{o.sub.name}</h2>
            {o.tagline && <div className="tl">{o.tagline}</div>}
            <button className="btn" onClick={() => (o.key === current ? morph(classRef, onDone) : choose(o.key))}>
              {o.key === current ? 'Keep' : 'Choose'} {o.short}
            </button>
          </div>
          <SubclassBody key={o.key} sub={o.sub} className={cls.name} level={classLevel(char, classRef)} />
        </div>
      )}
    </div>
  );
}

/** The chosen subclass, laid out like every other chosen thing, with the level's features as its text. */
export function SubclassSide({ classRef, sub, onChange, children }: { classRef: string; sub: Any; onChange: () => void; children: ReactNode }) {
  const { view, ui } = useApp();
  const cls = view.findClass(classRef);
  if (!cls) return null;
  const pic = ui.showArt ? subclassPic(view, cls, sub) : undefined;
  const { tagline } = subclassParts(view, sub);
  return (
    <div data-choice={`subclass:${classRef}`}>
      <Chosen part pic={pic} eyebrow={[sourceName(view, sub.source), cls.subclassTitle ?? 'Subclass'].join(' · ')} name={sub.name} noun="subclass" tagline={tagline} onChange={() => morph(classRef, onChange)}>
        {children}
      </Chosen>
    </div>
  );
}
