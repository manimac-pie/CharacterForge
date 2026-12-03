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
  { id: 'setting', label: 'Settings', match: (g) => g === 'setting' || g === 'setting-alt' },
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
    <div className="page">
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
      <div className="settings-grid">
        <div className="stack">
        <div className="panel pad">
          <div className="sec-title">
            <h3>Rules edition</h3>
          </div>
          <div className="seg">
            <button className={s.edition === '2014' ? 'on' : ''} onClick={() => setEdition('2014')}>
              2014 (PHB)
            </button>
            <button className={s.edition === '2024' ? 'on' : ''} onClick={() => setEdition('2024')}>
              2024 (XPHB)
            </button>
          </div>
          <p className="small muted" style={{ margin: '8px 0 18px' }}>
            {s.edition === '2024'
              ? 'Ability score increases and an Origin feat come from your background. Older options that were reprinted in a 2024 book you enable are hidden.'
              : 'Ability score increases come from your species. Content from 2024 books is hidden.'}
          </p>

          <div className="sec-title">
            <h3>Source books</h3>
            <span className="muted small">{s.sources.length} selected</span>
            <div className="spacer" />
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
          <input className="input" placeholder="Filter books…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          {grouped.map(
            (g) =>
              g.list.length > 0 && (
                <div className="book-group" key={g.id}>
                  <h4>{g.label}</h4>
                  {g.id === 'adventure' || g.id === 'other' || g.id === 'homebrew' ? (
                    <>
                      <div className="booklist">
                        {(showAll[g.id] || filter ? g.list : g.list.slice(0, 8)).map((src) => (
                          <label className="check" key={src.id}>
                            <input type="checkbox" checked={s.sources.includes(src.id)} onChange={() => toggleSource(src.id)} />
                            {src.name}
                            <span className="src">{src.abbreviation ?? src.id}</span>
                          </label>
                        ))}
                      </div>
                      {g.list.length > 8 && !filter && (
                        <button className="link" onClick={() => setShowAll({ ...showAll, [g.id]: !showAll[g.id] })}>
                          {showAll[g.id] ? 'Show fewer' : `Show ${g.list.length - 8} more`}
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
                  )}
                </div>
              ),
          )}
        </div>

        <HomebrewPanel homebrew={s.homebrew} onChange={setHomebrew} sources={data.sources} loading={loadingBrew} errors={data.brewErrors ?? []} />
        </div>
        <div className="stack">
          <div className="panel pad">
            <div className="sec-title">
              <h3>Appearance</h3>
            </div>
            <div className="toggle-row">
              <div className="lbl">
                Dark mode<small>Also in the top bar</small>
              </div>
              <Toggle on={ui.dark} onChange={(v) => setUi({ ...ui, dark: v })} label="Dark mode" />
            </div>
            <div className="toggle-row">
              <div className="lbl">
                Show artwork<small>Official art from the 5etools image mirror. Turn off for a lighter, faster page.</small>
              </div>
              <Toggle on={ui.showArt} onChange={(v) => setUi({ ...ui, showArt: v })} label="Show artwork" />
            </div>
          </div>
          <div className="panel pad">
            <div className="sec-title">
              <h3>Character options</h3>
            </div>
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
            <div className="sec-title">
              <h3>Ability scores</h3>
            </div>
            {(Object.keys(ABILITY_METHOD_LABELS) as AbilityMethod[]).map((m) => (
              <label className="check" key={m}>
                <input type="checkbox" checked={s.abilityMethods.includes(m)} onChange={() => toggleMethod(m)} />
                {ABILITY_METHOD_LABELS[m]}
              </label>
            ))}
          </div>
          <div className="panel pad">
            <div className="sec-title">
              <h3>Hit points</h3>
            </div>
            <div className="small muted" style={{ marginBottom: 4 }}>
              HP when leveling up
            </div>
            {(
              [
                ['average', 'Fixed average'],
                ['roll', 'Roll hit dice'],
                ['max', 'Maximum'],
              ] as const
            ).map(([v, l]) => (
              <label className="check" key={v}>
                <input type="radio" name="hp" checked={s.hpMethod === v} onChange={() => set('hpMethod', v)} />
                {l}
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
