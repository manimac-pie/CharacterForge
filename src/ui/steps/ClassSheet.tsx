/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Class / subclass info in the "sheet" design: art header with the name on it, the book's description,
 * a slim stats line, plain-text training, and features that show their first lines and open to the full text.
 * On phones it opens as a slide-up sheet; on desktop the same content sits in the side panel / inline reader.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Any, titleCase } from '../../data/util';
import { classFeatureKey, parseClassFeatureRef, parseSubclassFeatureRef, subclassFeatureKey } from '../../data/loader';
import { stripTags } from '../../data/tags';
import { Art, type ArtRef, fluffArt, initials } from '../Art';
import { useApp } from '../context';
import { Entries } from '../Entries';
import { sourceName } from './common';

type View = ReturnType<typeof useApp>['view'];

export function useIsPhone(): boolean {
  const q = '(max-width: 900px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

const AB: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
const cleanProf = (x: any) => titleCase((typeof x === 'string' ? x : x?.proficiency ?? x?.full ?? '').replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1'));

/** First plain paragraph of some entries (book text), tags removed. */
function firstPara(entries: any): string | undefined {
  let out: string | undefined;
  const walk = (n: any) => {
    if (out) return;
    if (typeof n === 'string') out = n;
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n?.entries && n.type !== 'refSubclassFeature') walk(n.entries);
  };
  walk(entries);
  return out ? stripTags(out) : undefined;
}

/* ------------------------------------------------------------------ sheet */

/** Slide-up sheet (phones). Art header with ‹ › ✕ (swipe the picture to flip), scrolling body, fixed footer. */
export function Sheet({
  art,
  dim,
  eyebrow,
  title,
  tagline,
  pos,
  onPrev,
  onNext,
  onClose,
  footer,
  children,
}: {
  art?: ArtRef;
  dim?: boolean;
  eyebrow: ReactNode;
  title: string;
  tagline?: string;
  pos?: { i: number; n: number };
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev?.();
      if (e.key === 'ArrowRight') onNext?.();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, onPrev, onNext]);
  // Flipping to another item starts at the top.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [title]);
  return createPortal(
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label={title}>
        <div className="sheet-body" ref={body}>
          <div
            className={`sh-hero ${dim ? 'dim' : ''}`}
            onPointerDown={(e) => !(e.target as HTMLElement).closest('button') && (start.current = e.clientX)}
            onPointerUp={(e) => {
              if (start.current === null) return;
              const dx = e.clientX - start.current;
              start.current = null;
              if (dx < -40) onNext?.();
              if (dx > 40) onPrev?.();
            }}
          >
            <Art art={art} show mono={initials(title)} />
            <div className="grab" />
            <button className="ibtn x" onClick={onClose} aria-label="Close">
              ✕
            </button>
            <button className="ibtn prev" onClick={onPrev} disabled={!onPrev} aria-label="Previous">
              ‹
            </button>
            <button className="ibtn next" onClick={onNext} disabled={!onNext} aria-label="Next">
              ›
            </button>
            <div className="sh-title">
              <div className="eyebrow">
                {eyebrow}
                {pos && pos.n > 1 && pos.n <= 24 && (
                  <span className="dots" aria-label={`${pos.i + 1} of ${pos.n}`}>
                    {Array.from({ length: pos.n }, (_, k) => (
                      <i key={k} className={k === pos.i ? 'on' : ''} />
                    ))}
                  </span>
                )}
              </div>
              <h1>{title}</h1>
              {tagline && <div className="tl">{tagline}</div>}
            </div>
          </div>
          <div className="sh-content">{children}</div>
        </div>
        <div className="sheet-foot">{footer}</div>
      </div>
    </div>,
    // inside .app so the light/dark theme variables apply
    document.querySelector('.app') ?? document.body,
  );
}

/** A feature row: name (+ level badge) and its first lines; opens to the full book text. */
export function FeatureRow({ name, entries, level, later }: { name: string; entries: any; level?: number; later?: boolean }) {
  const { view } = useApp();
  const pv = firstPara(entries);
  return (
    <details className={`frow ${later ? 'later' : ''}`}>
      <summary>
        <b>
          {level !== undefined && <span className="lv">Lv {level}</span>}
          {name}
        </b>
        {pv && <span className="pv">{pv}</span>}
        <span className="cv" aria-hidden>
          ›
        </span>
      </summary>
      <div className="fb entries">
        <Entries entries={entries} view={view} />
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ class */

export function classFacts(view: View, cls: Any) {
  const sp = cls.startingProficiencies ?? {};
  const skills = (sp.skills ?? [])[0];
  const primary = (cls.primaryAbility ?? []).map((o: Record<string, boolean>) => Object.keys(o).map((k) => AB[k] ?? k).join('+')).join('/');
  const saves = (cls.proficiency ?? []).map((a: string) => AB[a] ?? a).join(' · ');
  const subLevel: number | undefined = (cls.classFeatures ?? []).map((f: Any) => (typeof f === 'string' ? undefined : f.gainSubclassFeature ? parseClassFeatureRef(f.classFeature).level : undefined)).find(Boolean);
  const lvl1 = (cls.classFeatures ?? [])
    .map((f: Any) => parseClassFeatureRef(typeof f === 'string' ? f : f.classFeature))
    .filter((p: { level: number }) => p.level === 1)
    .map((p: { name: string; className: string; classSource: string; level: number; source: string }) => view.data.classFeatures.get(classFeatureKey(p.name, p.className, p.classSource, p.level, p.source)) ?? { name: p.name, entries: [] });
  return {
    hd: cls.hd?.faces,
    primary,
    saves,
    armor: (sp.armor ?? []).map(cleanProf).join(', '),
    weapons: (sp.weapons ?? []).map(cleanProf).join(', '),
    skillCount: skills?.choose?.count ?? (skills?.choose ? 1 : skills?.any),
    skillFrom: skills?.choose ? (skills.choose.from ?? []).map((s: string) => titleCase(s)).join(', ') : skills?.any ? 'any skills' : '',
    subLevel,
    lvl1,
    lore: firstPara(view.fluffOf('class', cls)?.entries),
  };
}

/** Body of the class info (everything under the art header). */
export function ClassInfoBody({ cls, children }: { cls: Any; children?: ReactNode }) {
  const { view } = useApp();
  const f = classFacts(view, cls);
  const subs = view.subclassesOf(cls);
  return (
    <>
      {f.lore && <p className="lead">{f.lore}</p>}
      <div className="statline">
        <div>
          <b>d{f.hd}</b>
          <small>Hit die</small>
        </div>
        {f.primary && (
          <div>
            <b>{f.primary}</b>
            <small>Main</small>
          </div>
        )}
        <div>
          <b>{f.saves}</b>
          <small>Saves</small>
        </div>
      </div>
      {children}
      <div className="sh-sec">
        <h3>Training</h3>
        <dl className="train">
          <dt>Armor</dt>
          <dd>{f.armor || <span className="k">None</span>}</dd>
          <dt>Weapons</dt>
          <dd>{f.weapons || <span className="k">None</span>}</dd>
          {f.skillFrom && (
            <>
              <dt>Skills</dt>
              <dd>
                <span className="k">Choose {f.skillCount} from</span> {f.skillFrom}
              </dd>
            </>
          )}
        </dl>
      </div>
      {f.lvl1.length > 0 && (
        <div className="sh-sec">
          <h3>At level 1</h3>
          {f.lvl1.map((x: Any, i: number) => (
            <FeatureRow key={i} name={x.name} entries={x.entries ?? []} />
          ))}
        </div>
      )}
      {f.subLevel && (
        <div className="sh-sec">
          <h3>
            {cls.subclassTitle ?? 'Subclass'} · level {f.subLevel}
          </h3>
          <p className="subs-line">
            You choose one at {cls.name} {f.subLevel}
            {subs.length ? ': ' : '.'}
            {subs.map((s, i) => (
              <span key={i}>
                {i > 0 && ', '}
                <b>{s.name}</b>
              </span>
            ))}
            {subs.length ? '.' : ''}
          </p>
        </div>
      )}
    </>
  );
}

/** Desktop side panel: art banner with the name on it, the action button, then the body. */
export function InfoPanel({ art, eyebrow, title, action, note, children }: { art?: ArtRef; eyebrow: ReactNode; title: string; action?: ReactNode; note?: ReactNode; children: ReactNode }) {
  const { ui } = useApp();
  return (
    <div className="class-info">
      <div className="ci-banner">
        {ui.showArt && <Art art={art} show mono={initials(title)} credit />}
        <div className="sh-title">
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="ci-act">{action}</div>
      {note}
      {children}
    </div>
  );
}

export function ClassInfoPanel({ cls, action, note }: { cls: Any; action?: ReactNode; note?: ReactNode }) {
  const { view } = useApp();
  return (
    <InfoPanel art={fluffArt(view, 'class', cls)} eyebrow={sourceName(view, cls.source)} title={cls.name} action={action} note={note}>
      <ClassInfoBody cls={cls} />
    </InfoPanel>
  );
}

/* ---------------------------------------------------------------- species */

const SIZE: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };

export function speciesFacts(race: Any) {
  const sp = race.speed;
  const walk = typeof sp === 'number' ? sp : sp?.walk ?? 30;
  const extra = typeof sp === 'object' && sp ? Object.entries(sp).filter(([k, v]) => k !== 'walk' && (typeof v === 'number' || v === true)).map(([k, v]) => `${titleCase(k)}${typeof v === 'number' ? ` ${v}` : ''}`) : [];
  return {
    size: (race.size ?? ['M']).map((x: string) => SIZE[x] ?? x).join(' or '),
    speed: `${walk} ft`,
    extra,
    darkvision: race.darkvision as number | undefined,
  };
}

/** Body of the species info: description, size/speed/darkvision line, traits (first lines → full text), lineages. */
export function SpeciesInfoBody({ race, lineages }: { race: Any; lineages: string[] }) {
  const { view } = useApp();
  const f = speciesFacts(race);
  const lore = firstPara(view.fluffOf('race', race)?.entries);
  const traits = (race.entries ?? []).filter((e: any) => e && typeof e === 'object' && e.name);
  return (
    <>
      {lore && <p className="lead">{lore}</p>}
      <div className="statline">
        <div>
          <b>{f.size}</b>
          <small>Size</small>
        </div>
        <div>
          <b>{f.speed}</b>
          <small>Speed</small>
        </div>
        <div>
          <b>{f.darkvision ? `${f.darkvision} ft` : '—'}</b>
          <small>Darkvision</small>
        </div>
      </div>
      {f.extra.length > 0 && (
        <dl className="train" style={{ marginBottom: 14 }}>
          <dt>Also</dt>
          <dd>{f.extra.join(', ')}</dd>
        </dl>
      )}
      {traits.length > 0 && (
        <div className="sh-sec">
          <h3>Traits</h3>
          {traits.map((t: any, i: number) => (
            <FeatureRow key={i} name={stripTags(t.name)} entries={t.entries ?? []} />
          ))}
        </div>
      )}
      {lineages.length > 0 && (
        <div className="sh-sec">
          <h3>{race.edition === 'one' ? 'Lineage' : 'Subrace / variant'}</h3>
          <p className="subs-line">
            You choose one after picking {race.name}:{' '}
            {lineages.map((n, i) => (
              <span key={i}>
                {i > 0 && ', '}
                <b>{n}</b>
              </span>
            ))}
            .
          </p>
        </div>
      )}
    </>
  );
}

/* --------------------------------------------------------------- subclass */

export interface SubItem {
  level: number;
  name: string;
  entries: any[];
}

/** A subclass split into tagline, intro text and its features by level (header refs resolved). */
export function subclassParts(view: View, sub: Any) {
  const get = (ref: string) => {
    const p = parseSubclassFeatureRef(ref);
    return { p, f: view.data.subclassFeatures.get(subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source)) };
  };
  const headers = (sub?.subclassFeatures ?? []).map((r: string) => {
    const { p, f } = get(r);
    return { level: p.level, name: f?.name ?? p.name, entries: (f?.entries ?? []) as any[] };
  });
  const first = headers[0];
  const lead = first?.entries[0];
  const tagline = typeof lead === 'string' && lead.length < 70 && !/[.]$/.test(lead.trim()) ? stripTags(lead) : undefined;
  const isRef = (e: any) => e && typeof e === 'object' && e.type === 'refSubclassFeature';
  const intro = first ? first.entries.filter((e: any) => !isRef(e) && e !== lead).concat(tagline ? [] : [lead]).filter((e: any) => typeof e === 'string') : [];
  const items: SubItem[] = [];
  headers.forEach((h: SubItem, i: number) => {
    const refs = h.entries.filter(isRef);
    if (refs.length) {
      for (const r of refs) {
        const { p, f } = get(r.subclassFeature);
        items.push({ level: p.level, name: f?.name ?? p.name, entries: f?.entries ?? [] });
      }
      // a later header with its own text besides refs keeps it as a feature too
      if (i > 0 && h.entries.some((e) => !isRef(e))) items.push({ ...h, entries: h.entries.filter((e) => !isRef(e)) });
    } else if (i > 0) items.push(h);
  });
  return { tagline, intro: intro.map((s: any) => stripTags(String(s))), items, named: items.map((x) => ({ level: x.level, name: x.name })) };
}

export function SubclassBody({ sub, className, level }: { sub: Any; className: string; level: number }) {
  const { view } = useApp();
  const parts = subclassParts(view, sub);
  const levels = [...new Set(parts.items.map((x) => x.level))];
  const now = parts.items.filter((x) => x.level <= level);
  const later = parts.items.filter((x) => x.level > level);
  return (
    <>
      {parts.intro[0] && <p className="lead">{parts.intro[0]}</p>}
      {levels.length > 0 && (
        <div className="statline">
          {levels.map((l) => {
            const n = parts.items.filter((x) => x.level === l).length;
            return (
              <div key={l} className={l > level ? 'later' : ''}>
                <b>{l}</b>
                <small>
                  {n} feature{n > 1 ? 's' : ''}
                </small>
              </div>
            );
          })}
        </div>
      )}
      {now.length > 0 && (
        <div className="sh-sec">
          <h3>
            You get now · {className} {level}
          </h3>
          {now.map((x, i) => (
            <FeatureRow key={i} name={x.name} entries={x.entries} level={x.level} />
          ))}
        </div>
      )}
      {later.length > 0 && (
        <div className="sh-sec">
          <h3>Later</h3>
          {later.map((x, i) => (
            <FeatureRow key={i} name={x.name} entries={x.entries} level={x.level} later />
          ))}
        </div>
      )}
      {!parts.items.length && <p className="muted small">This subclass has no feature text in the data.</p>}
    </>
  );
}

