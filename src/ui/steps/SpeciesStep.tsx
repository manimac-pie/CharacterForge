import { useState } from 'react';
import { SpeciesInfoBody, SpeciesStatline, speciesFacts } from './ClassSheet';
import { EntityPicker } from './EntityPicker';
import type { Any } from '../../data/util';
import { variantOptions } from '../../rules/analyze';
import { Art, fluffArt } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { AppliedList, StepChoices, sourceAbbr, sourceName } from './common';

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
            <SpeciesStatline race={sp} />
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
            <div className="entries">{tab === 'traits' || !fluff ? <Entries entries={sp.entries} view={view} optionTables /> : <Lore fluff={fluff} view={view} max={99} />}</div>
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

/** Species cards: click to read (popup on laptops/PCs, slide-up sheet on phones), then Choose. */
function SpeciesPicker({ current, onPick, onCancel }: { current?: string; onPick: (ref: string) => void; onCancel?: () => void }) {
  const { view } = useApp();
  return (
    <EntityPicker
      list={view.races}
      noun="species"
      current={current}
      onPick={onPick}
      onCancel={onCancel}
      art={(r) => fluffArt(view, 'race', r)}
      sub={(r: Any) => {
        const x = speciesFacts(r);
        return [x.size, x.darkvision ? `Darkvision ${x.darkvision} ft` : ''].filter(Boolean).join(' · ');
      }}
      mini={(r) => speciesFacts(r).size}
      body={(r) => <SpeciesInfoBody race={r} lineages={variantOptions(r).map((v) => v.label)} />}
    />
  );
}
