/**
 * The subclass choice: a row of tall pictures. Clicking one opens its book text underneath, clicking it again closes it.
 * Once chosen, the picture stands under the subclass's name (SubclassSide) with the level's features beside it.
 */
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Any } from '../../data/util';
import { classLevel } from '../../model/levels';
import { paintedPart, paintedPartOf, readable } from '../Art';
import { useApp } from '../context';
import { type SubclassPic, subclassPic } from '../subclassArt';
import { SubclassBody, subclassParts } from './ClassSheet';
import { sourceName } from './common';

const keyOf = (x: Any) => `${x.name}|${x.source}`;

/** Lets the picture glide between the row and its place under the name, where the browser can. */
function morph(update: () => void) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  document.startViewTransition(() => flushSync(update));
}

export function Pic({ pic }: { pic: SubclassPic }) {
  const { url } = pic.art;
  const [seen, setSeen] = useState<{ url: string; ratio: number }>();
  const [l, t, r, b] = paintedPartOf(url) ?? [0, 0, 1, 1];
  const [x, y] = pic.pos.split(' ').map((v) => parseFloat(v) / 100);
  const style = { '--l': l, '--t': t, '--w': r - l, '--h': b - t, '--x': x, '--y': y, '--ratio': seen?.url === url ? seen.ratio : 0.75 } as CSSProperties;
  return (
    <span className={`scp-pic ${pic.generic ? 'generic' : ''}`} style={style} aria-hidden>
      <img
        key={url}
        src={url}
        alt=""
        crossOrigin={readable(url) ? 'anonymous' : undefined}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (readable(url) && !paintedPartOf(url)) paintedPart(img, url);
          setSeen({ url, ratio: img.naturalWidth / img.naturalHeight });
        }}
        onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
      />
    </span>
  );
}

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
  // On phones the row scrolls sideways: start with the current choice in sight.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('.cur');
    if (el && row.current) row.current.scrollLeft = el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2;
  }, []);
  if (!cls) return null;

  const title = cls.subclassTitle ?? 'Subclass';
  const choose = (v: string | undefined) => {
    morph(() => {
      setChar((c) => ({ ...c, classes: c.classes.map((p) => (p.ref === classRef ? { ...p, subclass: v } : p)) }));
      onDone();
    });
    // The page gets shorter; don't leave the reader further down than the level they were on.
    requestAnimationFrame(() => {
      const level = document.querySelector(`[data-choice="${CSS.escape(`subclass:${classRef}`)}"]`)?.closest('.clv');
      if (level && level.getBoundingClientRect().top < 0) level.scrollIntoView({ block: 'start' });
    });
  };
  const o = options.find((x) => x.key === open);

  return (
    <div className="scp" data-choice={`subclass:${classRef}`}>
      {current && (
        <div className="scp-head">
          <h4>{title}</h4>
          <button className="link" onClick={() => morph(onDone)}>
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
            style={x.key === open ? { viewTransitionName: 'subclass-pic' } : undefined}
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
            <button className="btn" onClick={() => (o.key === current ? morph(onDone) : choose(o.key))}>
              {o.key === current ? 'Keep' : 'Choose'} {o.short}
            </button>
          </div>
          <SubclassBody key={o.key} sub={o.sub} className={cls.name} level={classLevel(char, classRef)} />
        </div>
      )}
    </div>
  );
}

/** The chosen subclass: its name with the picture beneath, beside the level's features. */
export function SubclassSide({ classRef, sub, onChange }: { classRef: string; sub: Any; onChange: () => void }) {
  const { view, ui } = useApp();
  const cls = view.findClass(classRef);
  if (!cls) return null;
  const pic = ui.showArt ? subclassPic(view, cls, sub) : undefined;
  const { tagline } = subclassParts(view, sub);
  return (
    <div className={`scp-side chosen ${pic ? '' : 'noart'}`} data-choice={`subclass:${classRef}`}>
      <div>
        <div className="eyebrow">{cls.subclassTitle ?? 'Subclass'}</div>
        <h2>{sub.name}</h2>
        {tagline && <div className="tl">{tagline}</div>}
        <button className="link" onClick={() => morph(onChange)}>
          Change
        </button>
      </div>
      {pic && (
        <div className="scp-slab" style={{ viewTransitionName: 'subclass-pic' }}>
          <Pic pic={pic} />
        </div>
      )}
    </div>
  );
}
