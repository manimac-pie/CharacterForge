import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameData, SourceInfo } from '../data/loader';
import { ABILITY_METHOD_LABELS, type AbilityMethod, CORE_SOURCES, EDITION_LABELS, type Edition, HP_METHOD_LABELS, type HpMethod, type Settings, switchEdition } from '../model/settings';
import { Art } from './Art';
import { Icon } from './Icon';
import type { BrewDraft } from '../App';
import type { UiPrefs } from './context';
import { HomebrewPopup, brewBook, useBrewContents, useBrewIndex } from './HomebrewPanel';
import { Popup } from './Popup';

interface Props {
  data: GameData;
  initial: Settings;
  ui: UiPrefs;
  /** New character: the edition was already picked on the home page, so it isn't asked again here. */
  isNew: boolean;
  /** Leave without starting/saving. Gets the current settings so a new character's choices can be kept. */
  onCancel: (s: Settings) => void;
  onSave: (s: Settings) => void;
  /** Tells the app which homebrew to load while settings are open. */
  onBrewChange: (brew: BrewDraft) => void;
  /** Loads the homebrew again, for files that couldn't be opened. */
  onBrewReload: () => void;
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

export function SettingsPage({ data, initial, ui, isNew, onCancel, onSave, onBrewChange, onBrewReload, loadingBrew }: Props) {
  const [s, setS] = useState<Settings>(initial);
  // Load homebrew as soon as it's added, so its books can be picked right away.
  useEffect(() => onBrewChange({ homebrew: s.homebrew, homebrewFiles: s.homebrewFiles }), [s.homebrew, s.homebrewFiles, onBrewChange]);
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
  /** `uploads`: contents of newly uploaded files, by entry. Files taken off the list lose their contents too. */
  const setHomebrew = (list: string[], uploads: Record<string, unknown> = {}) =>
    setS((p) => {
      const removed = p.homebrew.filter((x) => !list.includes(x));
      const removedSources = new Set(data.sources.filter((x) => x.brew && removed.includes(x.brew)).map((x) => x.id));
      removed.forEach((r) => handledBrews.current.delete(r));
      const files = Object.entries({ ...p.homebrewFiles, ...uploads }).filter(([k]) => list.includes(k));
      return { ...p, homebrew: list, homebrewFiles: files.length ? Object.fromEntries(files) : undefined, sources: p.sources.filter((x) => !removedSources.has(x)) };
    });
  const [filter, setFilter] = useState('');
  const [pop, setPop] = useState<'books' | 'brew' | null>(null);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  // Only show books that actually contain character options.
  const usefulSources = useMemo(() => {
    const set = new Set<string>();
    for (const list of [data.races, data.backgrounds, data.classes, data.feats, data.spells, data.optionalFeatures]) for (const e of list) set.add(String(e.source));
    // The 2024 Monster Manual has more beasts for Wild Shape than the Player's Handbook.
    for (const b of data.beasts) if (b.edition === 'one' && b.cr) set.add(String(b.source));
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
  const setEdition = (ed: Edition) => setS((p) => switchEdition(p, ed));
  const img = (id: string) => ({ url: `${s.imageUrl.replace(/\/+$/, '')}/covers/${id}.webp` });

  const placed = new Set<string>();
  const grouped = GROUPS.map((g) => {
    const list = sources.filter((src) => !placed.has(src.id) && g.match(src.group));
    list.forEach((x) => placed.add(x.id));
    return { ...g, list: list.filter((x) => !filter || `${x.name} ${x.id}`.toLowerCase().includes(filter.toLowerCase())) };
  });

  // Homebrew has its own card.
  const isBrew = (id: string) => data.sources.some((x) => x.id === id && x.group === 'homebrew');
  const official = s.sources.filter((id) => !isBrew(id));
  const picked = official.map((id) => sources.find((x) => x.id === id)).filter((x): x is SourceInfo => !!x);
  const pickedNames = picked.slice(0, 3).map((x) => x.name.replace(/ \((2014|2024)\)$/, ''));
  const closePop = () => setPop(null);

  // Homebrew card
  const { index: brewIndex } = useBrewIndex();
  const [fixing, setFixing] = useState<string>();
  const openBrew = (entry?: string) => {
    setFixing(entry);
    setPop('brew');
  };
  const failedBrew = s.homebrew.filter((e) => data.brewFailed?.includes(e));
  const goodBrew = s.homebrew.filter((e) => !failedBrew.includes(e));
  const { found: brewFound } = useBrewContents(brewIndex ? goodBrew.filter((e) => !brewIndex.byEntry.has(e)) : [], s.homebrewFiles);
  const brewBooks = goodBrew.map((e) => {
    const c = brewFound[e] instanceof Error ? undefined : brewFound[e];
    return { ...brewBook(e, brewIndex, c), url: brewIndex?.covers[e] ?? c?.cover };
  });
  const brewTitles = brewBooks.map((b) => b.title);
  const brewFan = brewBooks.filter((b): b is typeof b & { url: string } => !!b.url).slice(0, 4);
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
        <div className="eyebrow">{isNew ? `New character · ${EDITION_LABELS[s.edition]} · Player's Handbook (${s.edition})` : "Saved inside this character's file"}</div>
        <h1>{isNew ? 'Customize' : 'Settings'}</h1>
      </div>

      {!isNew && (
      <div className="ts-eds" role="radiogroup" aria-label="Rules edition">
        {(['2014', '2024'] as Edition[]).map((ed) => (
          <button key={ed} className={`ts-ed ${s.edition === ed ? 'on' : ''}`} role="radio" aria-checked={s.edition === ed} onClick={() => setEdition(ed)}>
            <Art art={img(ed === '2024' ? 'XPHB' : 'PHB')} show={ui.showArt} mono={EDITION_LABELS[ed]} />
            <span className="tx">
              <b>{EDITION_LABELS[ed]}</b>
              <small>Player's Handbook ({ed})</small>
            </span>
          </button>
        ))}
      </div>
      )}

      <div className="ts-cards">
        <div className="ts-card">
          <div className="hd">
            <Icon name="spell-book" />
            <h2>Books</h2>
            <span className="n">{official.length} on</span>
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
              {picked.length ? pickedNames.join(', ') + (picked.length > 3 ? ` and ${picked.length - 3} more` : '') : s.sources.length ? 'Homebrew only' : <span style={{ color: 'var(--warn)' }}>No books on. Choose at least one.</span>}
            </span>
            <button className="btn secondary" onClick={() => setPop('books')}>
              Choose books
            </button>
          </div>
        </div>

        <div className="ts-card">
          <div className="hd">
            <Icon name="quill-ink" />
            <h2>Homebrew</h2>
            <span className="n">{s.homebrew.length ? `${s.homebrew.length} added` : 'none'}</span>
          </div>
          {ui.showArt && brewFan.length > 0 && (
            <div className="ts-fan">
              {brewFan.map((b) => (
                <Art key={b.entry} className="pc" art={{ url: b.url }} show mono={b.title} />
              ))}
            </div>
          )}
          <div className="foot">
            <span className="small muted">{brewTitles.length ? brewTitles.slice(0, 2).join(', ') + (brewTitles.length > 2 ? ` and ${brewTitles.length - 2} more` : '') : failedBrew.length ? '' : 'No homebrew yet'}</span>
            <button className="btn secondary" onClick={() => openBrew()}>
              {s.homebrew.length ? 'Manage' : 'Add homebrew'}
            </button>
          </div>
          {failedBrew.length > 0 && (
            <div className="hb-failed">
              <span>
                {failedBrew.length} book{failedBrew.length === 1 ? '' : 's'} couldn’t be opened
              </span>
              <button className="link" onClick={() => openBrew(failedBrew[0])}>
                Fix
              </button>
              <button className="link" onClick={() => setHomebrew(s.homebrew.filter((e) => !failedBrew.includes(e)))}>
                Remove
              </button>
            </div>
          )}
        </div>

        <div className="ts-card wide">
          <div className="hd">
            <Icon name="dice-twenty-faces-twenty" />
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
                {(Object.keys(HP_METHOD_LABELS) as HpMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {HP_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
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

      <p className="credits">
        Lettering: the <a href="https://github.com/jonathonf/solbera-dnd-fonts">Solbera fonts</a> (
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>). Symbols: <a href="https://game-icons.net">game-icons.net</a> by Lorc, Delapouite and Skoll (
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>).
      </p>

      <div className="ts-bar">
        <span className="sum">
          <b>{s.edition} rules</b> · {s.sources.length} book{s.sources.length === 1 ? '' : 's'} · {ABILITY_METHOD_LABELS[s.abilityMethod].split(' (')[0]} · {{ average: 'Average', roll: 'Rolled', max: 'Maximum', manual: 'Manual' }[s.hpMethod]} HP
        </span>
        <span className="spacer" />
        <button className="btn secondary" onClick={() => onCancel(s)}>
          {isNew ? '← Back' : 'Cancel'}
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
        <HomebrewPopup
          homebrew={s.homebrew}
          files={s.homebrewFiles}
          onChange={setHomebrew}
          onReload={onBrewReload}
          onClose={closePop}
          loading={loadingBrew}
          failed={failedBrew}
          start={fixing}
          showArt={ui.showArt}
        />
      )}
    </div>
  );
}
