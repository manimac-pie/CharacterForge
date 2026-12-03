import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameData, SourceInfo } from '../data/loader';
import { ABILITY_METHOD_LABELS, type AbilityMethod, CORE_SOURCES, type Edition, type Settings } from '../model/settings';
import { Art } from './Art';
import type { UiPrefs } from './context';
import { HomebrewPanel } from './HomebrewPanel';

interface Props {
  data: GameData;
  initial: Settings;
  ui: UiPrefs;
  setUi: (u: UiPrefs) => void;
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

export function SettingsPage({ data, initial, ui, setUi, isNew, onCancel, onSave, onBrewChange, loadingBrew }: Props) {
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
  const [tab, setTabState] = useState<'books' | 'brew' | 'opts' | 'look'>('books');
  const tabsRef = useRef<HTMLDivElement>(null);
  // Switching tabs starts the new tab at its top (just under the sticky tab bar) instead of jumping around.
  const setTab = (t: typeof tab) => {
    const bar = tabsRef.current;
    const topbar = bar ? parseFloat(getComputedStyle(bar).top) || 0 : 0;
    // Where the tab bar sits in the page when it isn't stuck (its parent's position stays put).
    const barTop = bar ? bar.parentElement!.getBoundingClientRect().top + bar.offsetTop + window.scrollY - topbar : 0;
    const wasPast = window.scrollY > barTop;
    setTabState(t);
    if (wasPast) requestAnimationFrame(() => window.scrollTo({ top: barTop }));
  };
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
  const toggleMethod = (m: AbilityMethod) => {
    const next = s.abilityMethods.includes(m) ? s.abilityMethods.filter((x) => x !== m) : [...s.abilityMethods, m];
    if (next.length) set('abilityMethods', next);
  };
  const img = (id: string) => ({ url: `${s.imageUrl.replace(/\/+$/, '')}/covers/${id}.webp` });

  const placed = new Set<string>();
  const grouped = GROUPS.map((g) => {
    const list = sources.filter((src) => !placed.has(src.id) && g.match(src.group));
    list.forEach((x) => placed.add(x.id));
    return { ...g, list: list.filter((x) => !filter || `${x.name} ${x.id}`.toLowerCase().includes(filter.toLowerCase())) };
  });

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <div className="muted small">{isNew ? 'New character' : 'Applies to this character and is saved inside its file'}</div>
          <h1>Settings</h1>
        </div>
        <div className="spacer" />
        <button className="btn secondary" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn" disabled={!s.sources.length} onClick={() => onSave(s)}>
          {isNew ? 'Start creating →' : 'Save changes'}
        </button>
      </div>
      <div className="stabs" role="tablist" ref={tabsRef}>
        <button className={tab === 'books' ? 'on' : ''} onClick={() => setTab('books')} role="tab" aria-selected={tab === 'books'}>
          <span className="ti">📚</span> <span className="lbl-long">Rules &amp; books</span><span className="lbl-short">Books</span> <span className="cnt">{s.sources.length}</span>
        </button>
        <button className={tab === 'brew' ? 'on' : ''} onClick={() => setTab('brew')} role="tab" aria-selected={tab === 'brew'}>
          <span className="ti">🌙</span> Homebrew {s.homebrew.length > 0 && <span className="cnt">{s.homebrew.length}</span>}
        </button>
        <button className={tab === 'opts' ? 'on' : ''} onClick={() => setTab('opts')} role="tab" aria-selected={tab === 'opts'}>
          <span className="ti">⚙</span> <span className="lbl-long">Character options</span><span className="lbl-short">Options</span>
        </button>
        <button className={tab === 'look' ? 'on' : ''} onClick={() => setTab('look')} role="tab" aria-selected={tab === 'look'}>
          <span className="ti">🎨</span> <span className="lbl-long">Appearance</span><span className="lbl-short">Look</span>
        </button>
      </div>

      <div className="spane">
      {tab === 'books' && (
        <div className="panel pad">
          <div className="row wrap" style={{ marginBottom: 6 }}>
            <b>Rules edition</b>
            <div className="seg">
              <button className={s.edition === '2014' ? 'on' : ''} onClick={() => setEdition('2014')}>
                2014 (PHB)
              </button>
              <button className={s.edition === '2024' ? 'on' : ''} onClick={() => setEdition('2024')}>
                2024 (XPHB)
              </button>
            </div>
            <div className="spacer" />
            <input className="input" style={{ maxWidth: 240 }} placeholder="Filter books…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <p className="small muted" style={{ margin: '4px 0 6px' }}>
            {s.edition === '2024'
              ? 'Ability score increases and an Origin feat come from your background. Older options that were reprinted in a 2024 book you enable are hidden.'
              : 'Ability score increases come from your species. Content from 2024 books is hidden.'}
          </p>
          <div className="row" style={{ gap: 8 }}>
            <span className="muted small">{s.sources.length} books selected:</span>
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
          </div>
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
            if (g.id === 'core' || g.id === 'supplement' || g.id === 'homebrew')
              return (
                <div className="book-group" key={g.id}>
                  <h4>{g.label}</h4>
                  {body}
                </div>
              );
            return (
              <details className="book-group" key={`${g.id}-${filter ? 'f' : ''}`} open={!!filter || selectedHere > 0}>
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
        </div>
      )}

      {tab === 'brew' && <HomebrewPanel homebrew={s.homebrew} onChange={setHomebrew} sources={data.sources} loading={loadingBrew} errors={data.brewErrors ?? []} />}

      {tab === 'opts' && (
        <div className="two">
          <div className="panel pad">
            <div className="toggle-row">
              <div className="lbl">
                Multiclassing<small>Allow more than one class (from character level 2)</small>
              </div>
              <Toggle on={s.multiclass} onChange={(v) => set('multiclass', v)} label="Multiclassing" />
            </div>
            {s.edition === '2014' && (
              <>
                <div className="toggle-row">
                  <div className="lbl">
                    Feats<small>Optional rule: take a feat instead of an Ability Score Improvement</small>
                  </div>
                  <Toggle on={s.feats} onChange={(v) => set('feats', v)} label="Feats" />
                </div>
                <div className="toggle-row">
                  <div className="lbl">
                    Customize your origin<small>Tasha's: assign your species' ability bonuses freely</small>
                  </div>
                  <Toggle on={s.customOrigin} onChange={(v) => set('customOrigin', v)} label="Customize your origin" />
                </div>
              </>
            )}
          </div>
          <div className="panel pad">
            <b>Ability score methods</b>
            <div className="chips" style={{ margin: '8px 0 16px' }}>
              {(Object.keys(ABILITY_METHOD_LABELS) as AbilityMethod[]).map((m) => (
                <button key={m} className={`chip ${s.abilityMethods.includes(m) ? 'on' : ''}`} onClick={() => toggleMethod(m)} aria-pressed={s.abilityMethods.includes(m)}>
                  {ABILITY_METHOD_LABELS[m].split(' (')[0]}
                </button>
              ))}
            </div>
            <b>HP when leveling up</b>
            <div className="seg" style={{ marginTop: 8, display: 'flex', width: 'fit-content' }}>
              {(
                [
                  ['average', 'Average'],
                  ['roll', 'Roll'],
                  ['max', 'Maximum'],
                ] as const
              ).map(([v, l]) => (
                <button key={v} className={s.hpMethod === v ? 'on' : ''} onClick={() => set('hpMethod', v)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'look' && (
        <div className="panel pad" style={{ maxWidth: 560 }}>
          <div className="toggle-row">
            <div className="lbl">
              Dark mode<small>Also in the top bar</small>
            </div>
            <Toggle on={ui.dark} onChange={(v) => setUi({ ...ui, dark: v })} label="Dark mode" />
          </div>
          <div className="toggle-row">
            <div className="lbl">
              Show artwork<small>Official and homebrew art from the 5etools image collections. Turn off for a lighter, faster page.</small>
            </div>
            <Toggle on={ui.showArt} onChange={(v) => setUi({ ...ui, showArt: v })} label="Show artwork" />
          </div>
          <div className="toggle-row">
            <div className="lbl">
              Keep the character summary pinned open<small>On wide screens it sits beside the page instead of opening as a drawer</small>
            </div>
            <Toggle on={ui.pinned} onChange={(v) => setUi({ ...ui, pinned: v })} label="Pin summary" />
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
