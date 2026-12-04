import { useState } from 'react';
import { variantOptions } from '../../rules/analyze';
import { Art, fluffArt } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { AppliedList, MasterList, StepChoices, sourceAbbr, sourceName } from './common';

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
  const pick = (ref: string) => setChar((c) => (c.species === ref ? c : { ...c, species: ref, speciesVariant: undefined }));
  const art = fluffArt(view, 'race', sp) ?? fluffArt(view, 'race', base);
  const fluff = view.fluffOf('race', sp) ?? view.fluffOf('race', base);

  return (
    <div className="split">
      <MasterList
        list={view.races}
        selected={char.species}
        onPick={pick}
        placeholder="species"
        art={(r) => fluffArt(view, 'race', r)}
        sub={(r) => [(r.size ?? []).map((x: string) => SIZE[x] ?? x).join(' or '), r.darkvision ? `Darkvision ${r.darkvision} ft` : ''].filter(Boolean).join(' · ')}
      />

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
      ) : (
        <div className="panel pad muted">Pick a species from the list to see its traits.</div>
      )}
    </div>
  );
}
