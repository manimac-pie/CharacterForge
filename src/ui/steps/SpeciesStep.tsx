import { useState } from 'react';
import { InfoPanel, Sheet, SpeciesInfoBody, speciesFacts, useIsPhone } from './ClassSheet';
import { useEntityFilter } from './common';
import { type Any, refOf } from '../../data/util';
import { variantOptions } from '../../rules/analyze';
import { Art, fluffArt, initials } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { AppliedList, StepChoices, sourceAbbr, sourceName } from './common';

const SIZE: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large' };

/** What picking this lineage settles, shown on its button (e.g. the resistance it grants). */
function lineageGives(v: { resist?: unknown[] }, base: { resist?: unknown[] }): string {
  const own = (v.resist ?? []).filter((r): r is string => typeof r === 'string');
  const baseFixed = (base.resist ?? []).filter((r): r is string => typeof r === 'string');
  const extra = own.filter((r) => !baseFixed.includes(r));
  return extra.map((r) => r[0].toUpperCase() + r.slice(1)).join(', ');
}

export function SpeciesStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [tab, setTab] = useState<'traits' | 'lore'>('traits');
  const base = sheet.analysis.speciesBase;
  const sp = sheet.analysis.species;
  const variants = base ? variantOptions(base) : [];
  const [changing, setChanging] = useState(false);
  const pick = (ref: string) => {
    setChar((c) => (c.species === ref ? c : { ...c, species: ref, speciesVariant: undefined }));
    setChanging(false);
  };
  const art = fluffArt(view, 'race', sp) ?? fluffArt(view, 'race', base);
  const fluff = view.fluffOf('race', sp) ?? view.fluffOf('race', base);

  if (!base || !sp || changing) return <SpeciesPicker current={base ? char.species : undefined} onPick={pick} onCancel={base && sp ? () => setChanging(false) : undefined} />;

  return (
    <div className="species-chosen">
      <button className="backlink" onClick={() => setChanging(true)}>
        ‹ Back to choose species
      </button>
      {base && sp ? (
        <div className="panel detail">
          {ui.showArt && art && <Art className="detail-art" fade credit art={art} show />}
          <div className={`detail-body ${ui.showArt && art ? '' : 'noart'}`}>
            <h2>{base.name}</h2>
            <div className="row wrap" style={{ marginTop: 6 }}>
              <span className="tag acc">{sourceName(view, base.source)}</span>
              {(sp.creatureTypes ?? []).map((t: string) => (
                <span className="tag" key={t}>
                  {t}
                </span>
              ))}
            </div>
            <div className="facts">
              <div className="fact">
                <small>Size</small>
                <b>{(sp.size ?? ['M']).map((s: string) => SIZE[s] ?? s).join(' or ')}</b>
              </div>
              <div className="fact">
                <small>Speed</small>
                <b>{typeof sp.speed === 'number' ? `${sp.speed} ft` : `${sp.speed?.walk ?? 30} ft`}</b>
              </div>
              {sp.darkvision && (
                <div className="fact">
                  <small>Darkvision</small>
                  <b>{sp.darkvision} ft</b>
                </div>
              )}
            </div>
            <div className="tabs-inline" role="tablist">
              <button className={tab === 'traits' ? 'on' : ''} onClick={() => setTab('traits')} role="tab" aria-selected={tab === 'traits'}>
                Traits
              </button>
              {fluff && (
                <button className={tab === 'lore' ? 'on' : ''} onClick={() => setTab('lore')} role="tab" aria-selected={tab === 'lore'}>
                  Lore
                </button>
              )}
            </div>
            <div className="entries">{tab === 'traits' || !fluff ? <Entries entries={sp.entries} view={view} /> : <Lore fluff={fluff} view={view} max={99} />}</div>
            {variants.length > 0 && (
              <div className={`choice ${char.speciesVariant ? '' : 'need'}`}>
                <div className="q">
                  {base.edition === 'one' ? 'Lineage / variant' : 'Subrace / variant'}
                  <span className={`cnt ${char.speciesVariant ? 'done' : ''}`}>{char.speciesVariant ? '✓ 1 / 1' : '0 / 1'}</span>
                </div>
                <div className="chips">
                  {variants.map((v) => (
                    <button
                      key={v.value}
                      className={`chip ${char.speciesVariant === v.value ? 'on' : ''}`}
                      onClick={() => setChar((c) => ({ ...c, speciesVariant: c.speciesVariant === v.value ? undefined : v.value }))}
                    >
                      {v.label}
                      {lineageGives(v.entity, base) && <small>{lineageGives(v.entity, base)}</small>}
                      {v.entity.source !== base.source && <small>{sourceAbbr(view, v.entity.source)}</small>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <StepChoices step="species" />
            <AppliedList items={sheet.applied.filter((x) => (sp.entries ?? []).some((e: { name?: string }) => e?.name === x.from))} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Species cards: tap to read (side panel on desktop, slide-up sheet on phones), then Choose. */
function SpeciesPicker({ current, onPick, onCancel }: { current?: string; onPick: (ref: string) => void; onCancel?: () => void }) {
  const { view, ui } = useApp();
  const f = useEntityFilter(view.races);
  const phone = useIsPhone();
  const [focus, setFocus] = useState<string | undefined>(() => current ?? (view.races[0] ? refOf(view.races[0]) : undefined));
  const [sheetOpen, setSheetOpen] = useState(false);
  const race = focus ? view.races.find((r) => refOf(r).toLowerCase() === focus.toLowerCase()) : undefined;
  const list = f.filtered.map(refOf);
  const at = focus ? list.indexOf(focus) : -1;
  const sub = (r: Any) => {
    const x = speciesFacts(r);
    return [x.size, x.darkvision ? `Darkvision ${x.darkvision} ft` : ''].filter(Boolean).join(' · ');
  };
  const isCurrent = !!focus && focus.toLowerCase() === current?.toLowerCase();
  const button = race && (
    <button className="btn" disabled={isCurrent} onClick={() => onPick(focus!)}>
      {isCurrent ? 'Your current species' : `Choose ${race.name}`}
    </button>
  );
  const lineages = race ? variantOptions(race).map((v) => v.label) : [];
  return (
    <div className="panel cp">
      <div className="pad sp-head">
        <div className="row wrap" style={{ gap: 10 }}>
          <h3>Choose your species</h3>
          <div className="spacer" />
          {onCancel && current && (
            <button className="btn secondary sm" onClick={onCancel}>
              Keep {view.races.find((r) => refOf(r).toLowerCase() === current.toLowerCase())?.name ?? 'current'}
            </button>
          )}
        </div>
        <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={`Search ${view.races.length} species…`} value={f.q} onChange={(e) => f.setQ(e.target.value)} aria-label="Search species" />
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
      </div>
      <div className="cp-split">
        <div className="class-grid">
          {f.filtered.map((r) => {
            const ref = refOf(r);
            const cur = ref.toLowerCase() === current?.toLowerCase();
            return (
              <button
                key={ref}
                className={`pick ${focus === ref ? 'on' : ''}`}
                aria-pressed={focus === ref}
                onClick={() => {
                  setFocus(ref);
                  if (phone) setSheetOpen(true);
                }}
              >
                <Art art={fluffArt(view, 'race', r)} show={ui.showArt} mono={initials(r.name)} />
                <div className="b">
                  <b>{r.name}</b>
                  <div className="xs muted">
                    {sourceAbbr(view, r.source)}
                    {sub(r) && ` · ${sub(r)}`}
                  </div>
                  {cur && <div className="req ok">● current species</div>}
                </div>
              </button>
            );
          })}
          {!f.filtered.length && <p className="muted small">Nothing matches. Enable more books in Settings.</p>}
        </div>
        {!phone && (
          <div className="cp-info">
            {race && (
              <>
                <InfoPanel art={fluffArt(view, 'race', race)} eyebrow={sourceName(view, race.source)} title={race.name} action={button}>
                  <SpeciesInfoBody race={race} lineages={lineages} />
                </InfoPanel>
                <div className="cp-foot">{button}</div>
              </>
            )}
          </div>
        )}
      </div>
      {phone && sheetOpen && race && (
        <Sheet
          art={fluffArt(view, 'race', race)}
          eyebrow={sourceName(view, race.source)}
          title={race.name}
          pos={at >= 0 ? { i: at, n: list.length } : undefined}
          onPrev={at > 0 ? () => setFocus(list[at - 1]) : undefined}
          onNext={at >= 0 && at < list.length - 1 ? () => setFocus(list[at + 1]) : undefined}
          onClose={() => setSheetOpen(false)}
          footer={
            <>
              <div className="mini">
                <b>{race.name}</b>
                {speciesFacts(race).size}
              </div>
              {button}
            </>
          }
        >
          <SpeciesInfoBody race={race} lineages={lineages} />
        </Sheet>
      )}
    </div>
  );
}
