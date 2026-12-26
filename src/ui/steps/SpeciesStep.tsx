import { useState } from 'react';
import type { Any } from '../../data/util';
import { LINEAGE, variantOptions } from '../../rules/analyze';
import { fluffArt } from '../Art';
import { ChoiceCount, ClosedChoice } from '../Choice';
import { Chosen } from '../Chosen';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { useOpen } from '../useOpen';
import { useSteady } from '../useSteady';
import { SpeciesInfoBody, speciesFacts } from './ClassSheet';
import { EntityPicker } from './EntityPicker';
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

  const f = speciesFacts(sp);
  return (
    <Chosen
      pic={ui.showArt && art ? { art, pos: '50% 30%' } : undefined}
      eyebrow={[sourceName(view, base.source), ...(sp.creatureTypes ?? [])].join(' · ')}
      name={base.name}
      noun="species"
      onChange={() => {
        setChanging(true);
        window.scrollTo(0, 0);
      }}
      facts={[{ value: f.size, label: 'size' }, { value: f.speed, label: 'speed' }, ...(f.darkvision ? [{ value: `${f.darkvision} ft`, label: 'darkvision' }] : [])]}
    >
      <Lore fluff={fluff} view={view} max={1} />
      <h3>Traits</h3>
      <div className="entries">
        <Entries entries={sp.entries} view={view} optionTables />
      </div>
      {variants.length > 0 && <LineageChoice base={base} />}
      <StepChoices step="species" />
      <AppliedList items={sheet.applied.filter((x) => (sp.entries ?? []).some((e: { name?: string }) => e?.name === x.from))} />
    </Chosen>
  );
}

/** The lineage or subrace, chosen like everything else on the page. */
function LineageChoice({ base }: { base: Any }) {
  const { view, char, setChar } = useApp();
  const variants = variantOptions(base);
  const chosen = variants.find((v) => v.value === char.speciesVariant);
  const [open, setOpen, picked] = useOpen(!!chosen, [LINEAGE]);
  // A subrace adds its traits to the text above, which would push the options away from under your finger.
  const steady = useSteady();
  const label = base.edition === 'one' ? 'Lineage / variant' : 'Subrace / variant';
  if (!open) return <ClosedChoice spec={{ id: LINEAGE, label }} text={chosen?.label ?? ''} onChange={() => setOpen(true)} />;
  return (
    <div className={`choice ${chosen ? '' : 'need'}`} data-choice={LINEAGE}>
      <div className="q">
        {label}
        <ChoiceCount done={!!chosen} left={1} onClose={() => setOpen(false)} />
      </div>
      <div className="chips one">
        {variants.map((v) => (
          <button
            key={v.value}
            className={`chip ${chosen === v ? 'on' : ''}`}
            aria-pressed={chosen === v}
            onClick={(e) => {
              steady(e.currentTarget);
              setChar((c) => ({ ...c, speciesVariant: c.speciesVariant === v.value ? undefined : v.value }));
              picked();
            }}
          >
            {v.label}
            {lineageGives(v.entity, base) && <small>{lineageGives(v.entity, base)}</small>}
            {v.entity.source !== base.source && <small>{sourceAbbr(view, v.entity.source)}</small>}
          </button>
        ))}
      </div>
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
