import { refOf } from '../../data/util';
import { variantOptions } from '../../rules/analyze';
import { Art, fluffArt, initials } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { AppliedList, FilterBar, StepChoices, sourceAbbr, sourceName, useEntityFilter } from './common';

const SIZE: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large' };

export function SpeciesStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const f = useEntityFilter(view.races);
  const base = sheet.analysis.speciesBase;
  const sp = sheet.analysis.species;
  const variants = base ? variantOptions(base) : [];

  const pick = (ref: string) => setChar((c) => (c.species === ref ? c : { ...c, species: ref, speciesVariant: undefined }));

  return (
    <>
      <FilterBar f={f} placeholder="Search species…" />
      <div className="card-grid">
        {f.filtered.map((r) => {
          const ref = refOf(r);
          return (
            <button key={ref} className={`sp-card ${char.species === ref ? 'on' : ''}`} onClick={() => pick(ref)}>
              <Art art={fluffArt(view, 'race', r)} show={ui.showArt} mono={initials(r.name)} />
              <div className="nm">
                {r.name}
                <span>{sourceAbbr(view, r.source)}</span>
              </div>
            </button>
          );
        })}
        {!f.filtered.length && <p className="muted">No species match. Enable more books in Settings.</p>}
      </div>

      {base && sp ? (
        <div className="panel detail">
          {ui.showArt && fluffArt(view, 'race', sp) && <Art className="detail-art" fade credit art={fluffArt(view, 'race', sp)} show />}
          <div className={`detail-body ${ui.showArt && fluffArt(view, 'race', sp) ? '' : 'noart'}`}>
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
                <b>{sheet.speed}</b>
              </div>
              {sp.darkvision && (
                <div className="fact">
                  <small>Darkvision</small>
                  <b>{sp.darkvision} ft</b>
                </div>
              )}
            </div>
            <Lore fluff={view.fluffOf('race', sp) ?? view.fluffOf('race', base)} view={view} />
            {variants.length > 0 && (
              <div className="choice">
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
                      {v.entity.source !== base.source && <small>{sourceAbbr(view, v.entity.source)}</small>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <StepChoices step="species" />
            <AppliedList items={sheet.applied.filter((x) => (sp.entries ?? []).some((e: { name?: string }) => e?.name === x.from))} />
            <div className="entries" style={{ marginTop: 16 }}>
              <Entries entries={sp.entries} view={view} />
            </div>
          </div>
        </div>
      ) : (
        <p className="muted">Pick a species above to see its traits.</p>
      )}
    </>
  );
}
