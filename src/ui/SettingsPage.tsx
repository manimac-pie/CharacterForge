import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type GameData, type SourceInfo, homebrewLabel } from '../data/loader';
import { ABILITY_METHOD_LABELS, type AbilityMethod, CORE_SOURCES, type Edition, type HpMethod, type Settings } from '../model/settings';
import { Art } from './Art';
import type { UiPrefs } from './context';
import { HomebrewPanel } from './HomebrewPanel';
import { useIsPhone } from './steps/ClassSheet';

interface Props {
  data: GameData;
  initial: Settings;
  ui: UiPrefs;
  isNew: boolean;
  onCancel: () => void;
  onSave: (s: Settings) => void;
  /** Tells the app which homebrew to load while settings are open. */
  onBrewChange: (list: string[]) => void;
  loadingBrew: boolean;
}

const GROUPS: { id: string; label: string; match: (g: string) => boolean }[] = [
  { id: 'core', label: 'Core', match: (g) => g === 'core' },
  { id: 'supplement', label: 'Supplements', match: (g) => g === 'supplement' || g === 'supplement-alt' },
  { id: 'setting', label: 'Campaign settings', match: (g) => g === 'setting' || g === 'setting-alt' },
  { id: 'adventure', label: 'Adventures', match: (g) => g === 'adventure' },
  { id: 'homebrew', label: 'Homebrew & third-party', match: (g) => g === 'homebrew' },
  { id: 'other', label: 'Other', match: () => true },
];
const HIDDEN_GROUPS = new Set(['screen', 'recipe', 'homecraft']);

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

/** A centred popup on laptops/PCs, a slide-up sheet on phones (same look as the class and species pickers). */
function Popup({ title, onClose, foot, children }: { title: string; onClose: () => void; foot: ReactNode; children: ReactNode }) {
  const phone = useIsPhone();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className={`sheet-back ${phone ? '' : 'popup'}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet set-pop ${phone ? '' : 'popup'}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="set-pop-h">
          <h2>{title}</h2>
          <button className="ts-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-body set-pop-b">{children}</div>
        <div className="sheet-foot">{foot}</div>
      </div>
    </div>
  );
}

export function SettingsPage({ data, initial, ui, isNew, onCancel, onSave, onBrewChange, loadingBrew }: Props) {
  const [s, setS] = useState<Settings>(initial);
  // Load homebrew as soon as it's added, so its books can be picked right away.
  useEffect(() => onBrewChange(s.homebrew), [s.homebrew, onBrewChange]);
  // Switch on the books of newly added homebrew (matching the current edition).
  const handledBrews = useRef(new Set(initial.homebrew));
  useEffect(() => {
    const fresh = data.sources.filter((x) => x.group === 'homebrew' && x.brew && s.homebrew.includes(x.brew) && !handledBrews.current.has(x.brew));
    if (!fresh.length) return;
    const ed = s.edition === '2024' ? 'one' : 'classic';
    const enable = fresh.filter((x) => !x.edition || x.edition === ed).map((x) => x.id);
    fresh.forEach((x) => handledBrews.current.add(x.brew!));
    if (enable.length) setS((p) => ({ ...p, sources: [...new Set([...p.sources, ...enable])] }));
  }, [data.sources, s.homebrew, s.edition]);
  const setHomebrew = (list: string[]) =>
    setS((p) => {
      const removed = p.homebrew.filter((x) => !list.includes(x));
      const removedSources = new Set(data.sources.filter((x) => x.brew && removed.includes(x.brew)).map((x) => x.id));
      removed.forEach((r) => handledBrews.current.delete(r));
      return { ...p, homebrew: list, sources: p.sources.filter((x) => !removedSources.has(x)) };
    });
  const [filter, setFilter] = useState('');
  const [pop, setPop] = useState<'books' | 'brew' | null>(null);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  // Only show books that actually contain character options.
  const usefulSources = useMemo(() => {
    const set = new Set<string>();
    for (const list of [data.races, data.backgrounds, data.classes, data.feats, data.spells, data.optionalFeatures]) for (const e of list) set.add(String(e.source));
    for (const c of data.classes) for (const sc of c.subclasses ?? []) set.add(String(sc.source));
    return set;
  }, [data]);
  const sources = useMemo(() => {
    const known = new Map<string, SourceInfo>();
    // Show books with character options, plus anything already selected so the count always matches what's visible.
    for (const src of data.sources) if ((usefulSources.has(src.id) || initial.sources.includes(src.id)) && !HIDDEN_GROUPS.has(src.group)) known.set(src.id, src);
    for (const id of usefulSources) if (!known.has(id)) known.set(id, { id, name: id, group: 'other' });
    return [...known.values()].sort((a, b) => (a.published ?? '').localeCompare(b.published ?? ''));
  }, [data, usefulSources, initial.sources]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const toggleSource = (id: string) => set('sources', s.sources.includes(id) ? s.sources.filter((x) => x !== id) : [...s.sources, id]);
  const setEdition = (ed: Edition) => setS((p) => ({ ...p, edition: ed, sources: [...new Set([...p.sources.filter((x) => !CORE_SOURCES[p.edition].includes(x)), ...CORE_SOURCES[ed]])] }));
  const img = (id: string) => ({ url: `${s.imageUrl.replace(/\/+$/, '')}/covers/${id}.webp` });

  const placed = new Set<string>();
  const grouped = GROUPS.map((g) => {
    const list = sources.filter((src) => !placed.has(src.id) && g.match(src.group));
    list.forEach((x) => placed.add(x.id));
    return { ...g, list: list.filter((x) => !filter || `${x.name} ${x.id}`.toLowerCase().includes(filter.toLowerCase())) };
  });

  const picked = s.sources.map((id) => sources.find((x) => x.id === id)).filter((x): x is SourceInfo => !!x);
  const pickedNames = picked.slice(0, 3).map((x) => x.name.replace(/ \((2014|2024)\)$/, ''));
  const closePop = () => setPop(null);
  const bookLinks = (
    <span className="row small" style={{ gap: 8 }}>
      <span className="muted">{s.sources.length} on</span>
      <button className="link" onClick={() => set('sources', [...CORE_SOURCES[s.edition]])}>
        Core only
      </button>
      <span className="muted">·</span>
      <button className="link" onClick={() => set('sources', sources.map((x) => x.id))}>
        All
      </button>
      <span className="muted">·</span>
      <button className="link" onClick={() => set('sources', [])}>
        None
      </button>
    </span>
  );

  return (
    <div className="page settings-page tsetup">
      <div className="ts-head">
        <div className="eyebrow">{isNew ? 'New character' : "Saved inside this character's file"}</div>
        <h1>{isNew ? 'Set up your table' : 'Settings'}</h1>
      </div>

      <div className="ts-eds" role="radiogroup" aria-label="Rules edition">
        {(['2014', '2024'] as Edition[]).map((ed) => (
          <button key={ed} className={`ts-ed ${s.edition === ed ? 'on' : ''}`} role="radio" aria-checked={s.edition === ed} onClick={() => setEdition(ed)}>
            <Art art={img(ed === '2024' ? 'XPHB' : 'PHB')} show={ui.showArt} mono={ed} />
            <span className="ck">✓</span>
            <span className="tx">
              <b>{ed} Rules</b>
              <small>Player's Handbook ({ed})</small>
            </span>
          </button>
        ))}
      </div>
      <p className="ts-edtxt">
        {s.edition === '2024'
          ? 'Ability score increases and an Origin feat come from your background. Older options that were reprinted in a 2024 book you enable are hidden.'
          : 'Ability score increases come from your species. Content from 2024 books is hidden.'}
      </p>

      <div className="ts-cards">
        <div className="panel ts-card">
          <div className="hd">
            <span className="ic">📚</span>
            <h2>Books</h2>
            <span className="n">{s.sources.length} on</span>
          </div>
          {ui.showArt && picked.length > 0 && (
            <div className="ts-fan">
              {picked.slice(0, 4).map((src) => (
                <Art key={src.id} className="pc" art={img(src.id)} show mono={src.abbreviation ?? src.id} />
              ))}
            </div>
          )}
          <div className="foot">
            <span className="small muted">
              {picked.length ? pickedNames.join(', ') + (picked.length > 3 ? ` and ${picked.length - 3} more` : '') : <span style={{ color: 'var(--warn)' }}>No books on. Choose at least one.</span>}
            </span>
            <button className="btn secondary" onClick={() => setPop('books')}>
              Choose books
            </button>
          </div>
        </div>

        <div className="panel ts-card">
          <div className="hd">
            <span className="ic">🌙</span>
            <h2>Homebrew</h2>
            <span className="n">{s.homebrew.length ? `${s.homebrew.length} added` : 'none'}</span>
          </div>
          <p className="small muted" style={{ margin: '0 0 14px' }}>
            {s.homebrew.length ? s.homebrew.map(homebrewLabel).join(', ') : 'Homebrew and third-party books from the 5etools homebrew collection, or any link to a homebrew file.'}
          </p>
          <div className="foot">
            <span className="spacer" />
            <button className="btn secondary" onClick={() => setPop('brew')}>
              {s.homebrew.length ? 'Manage homebrew' : 'Add homebrew'}
            </button>
          </div>
        </div>

        <div className="panel ts-card wide">
          <div className="hd">
            <span className="ic">🎲</span>
            <h2>Character creation</h2>
          </div>
          <div className="ts-opts">
            <label className="opt">
              <b>Ability scores</b>
              <select className="input" value={s.abilityMethod} onChange={(e) => set('abilityMethod', e.target.value as AbilityMethod)}>
                {(Object.keys(ABILITY_METHOD_LABELS) as AbilityMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {ABILITY_METHOD_LABELS[m].split(' (')[0]}
                  </option>
                ))}
              </select>
            </label>
            <label className="opt">
              <b>HP when leveling up</b>
              <select className="input" value={s.hpMethod} onChange={(e) => set('hpMethod', e.target.value as HpMethod)}>
                <option value="average">Average</option>
                <option value="roll">Roll</option>
                <option value="max">Maximum</option>
              </select>
            </label>
            <div className="opt sw">
              <div>
                <b>Multiclassing</b>
                <small>From character level 2</small>
              </div>
              <Toggle on={s.multiclass} onChange={(v) => set('multiclass', v)} label="Multiclassing" />
            </div>
            {s.edition === '2014' && (
              <>
                <div className="opt sw">
                  <div>
                    <b>Feats</b>
                    <small>Take a feat instead of an Ability Score Improvement</small>
                  </div>
                  <Toggle on={s.feats} onChange={(v) => set('feats', v)} label="Feats" />
                </div>
                <div className="opt sw">
                  <div>
                    <b>Customize your origin</b>
                    <small>Tasha's: assign your species' ability bonuses freely</small>
                  </div>
                  <Toggle on={s.customOrigin} onChange={(v) => set('customOrigin', v)} label="Customize your origin" />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="ts-bar">
        <span className="sum">
          <b>{s.edition} rules</b> · {s.sources.length} book{s.sources.length === 1 ? '' : 's'} · {ABILITY_METHOD_LABELS[s.abilityMethod].split(' (')[0]} · {{ average: 'Average', roll: 'Rolled', max: 'Maximum' }[s.hpMethod]} HP
        </span>
        <span className="spacer" />
        <button className="btn secondary" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn" disabled={!s.sources.length} onClick={() => onSave(s)}>
          {isNew ? 'Start creating →' : 'Save changes'}
        </button>
      </div>

      {pop === 'books' && (
        <Popup
          title="Books"
          onClose={closePop}
          foot={
            <>
              {bookLinks}
              <button className="btn" onClick={closePop}>
                Done
              </button>
            </>
          }
        >
          <input className="input ts-filter" placeholder="Search books…" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
        {grouped.map((g) => {
          if (!g.list.length) return null;
          const asList = g.id === 'adventure' || g.id === 'other' || g.id === 'homebrew';
          const body = asList ? (
            <>
              <div className="booklist">
                {(showAll[g.id] || filter ? g.list : g.list.slice(0, 12)).map((src) => (
                  <label className="check" key={src.id}>
                    <input type="checkbox" checked={s.sources.includes(src.id)} onChange={() => toggleSource(src.id)} />
                    {src.name}
                    <span className="src">{src.abbreviation ?? src.id}</span>
                  </label>
                ))}
              </div>
              {g.list.length > 12 && !filter && (
                <button className="link" onClick={() => setShowAll({ ...showAll, [g.id]: !showAll[g.id] })}>
                  {showAll[g.id] ? 'Show fewer' : `Show ${g.list.length - 12} more`}
                </button>
              )}
            </>
          ) : (
            <div className="covers">
              {g.list.map((src) => {
                const on = s.sources.includes(src.id);
                return (
                  <button key={src.id} className={`cover ${on ? 'on' : ''}`} onClick={() => toggleSource(src.id)} aria-pressed={on} title={src.name}>
                    <Art art={img(src.id)} show={ui.showArt} mono={src.name}>
                      <span className="badge">{on ? '✓' : ''}</span>
                    </Art>
                    <div className="t">
                      {src.name} <span>{src.id}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          );
          const selectedHere = g.list.filter((x) => s.sources.includes(x.id)).length;
          if (g.id === 'core' || g.id === 'homebrew')
            return (
              <div className="book-group" key={g.id}>
                <h4>{g.label}</h4>
                {body}
              </div>
            );
          return (
            <details className="book-group" key={`${g.id}-${filter ? 'f' : ''}`} open={!!filter}>
              <summary>
                <h4>
                  {g.label} · {g.list.length}
                  {selectedHere ? ` (${selectedHere} on)` : ''}
                </h4>
              </summary>
              <div style={{ marginTop: 8 }}>{body}</div>
            </details>
          );
        })}
        </Popup>
      )}

      {pop === 'brew' && (
        <Popup
          title="Homebrew"
          onClose={closePop}
          foot={
            <button className="btn" onClick={closePop}>
              Done
            </button>
          }
        >
          <HomebrewPanel homebrew={s.homebrew} onChange={setHomebrew} sources={data.sources} loading={loadingBrew} errors={data.brewErrors ?? []} />
        </Popup>
      )}
    </div>
  );
}
