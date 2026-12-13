import { useState } from 'react';
import { stripTags } from '../../data/tags';
import type { Any } from '../../data/util';
import { Art, fluffArt } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { firstPara } from './ClassSheet';
import { EntityPicker } from './EntityPicker';
import { StepChoices, sourceName } from './common';

/** The skills a background always gives, e.g. "Insight, Religion". */
const skillsOf = (b: Any) =>
  Object.keys(b.skillProficiencies?.[0] ?? {})
    .filter((k) => k !== 'choose' && !k.startsWith('any'))
    .map((k) => stripTags(k).replace(/\b\w/g, (c) => c.toUpperCase()))
    .join(', ');

export function BackgroundStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [tab, setTab] = useState<'details' | 'lore'>('details');
  const [changing, setChanging] = useState(false);
  const bg = sheet.analysis.background;
  const art = fluffArt(view, 'background', bg);
  const fluff = view.fluffOf('background', bg);
  const pick = (ref: string) => {
    setChar((c) => ({ ...c, background: ref }));
    setChanging(false);
  };

  if (!bg || changing)
    return (
      <EntityPicker
        list={view.backgrounds}
        noun="background"
        plural="backgrounds"
        current={bg ? char.background : undefined}
        onPick={pick}
        onCancel={bg ? () => setChanging(false) : undefined}
        art={(b) => fluffArt(view, 'background', b)}
        sub={skillsOf}
        body={(b) => <BackgroundInfoBody bg={b} />}
      />
    );

  return (
    <div className="species-chosen">
      <button className="backlink" onClick={() => setChanging(true)}>
        ‹ Back to choose background
      </button>
      <div className="panel detail">
        {ui.showArt && art && <Art className="detail-art" fade credit art={art} show />}
        <div className={`detail-body ${ui.showArt && art ? '' : 'noart'}`}>
          <h2>{bg.name}</h2>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <span className="tag acc">{sourceName(view, bg.source)}</span>
          </div>
          <div className="tabs-inline" role="tablist">
            <button className={tab === 'details' ? 'on' : ''} onClick={() => setTab('details')} role="tab" aria-selected={tab === 'details'}>
              Details
            </button>
            {fluff && (
              <button className={tab === 'lore' ? 'on' : ''} onClick={() => setTab('lore')} role="tab" aria-selected={tab === 'lore'}>
                Lore
              </button>
            )}
          </div>
          <div className="entries">{tab === 'details' || !fluff ? <Entries entries={bg.entries} view={view} /> : <Lore fluff={fluff} view={view} max={99} />}</div>
          <StepChoices step="background" />
        </div>
      </div>
    </div>
  );
}

/** What a background's popup shows: the start of its lore, then what it gives, as in the book. */
function BackgroundInfoBody({ bg }: { bg: Any }) {
  const { view } = useApp();
  const lore = firstPara(view.fluffOf('background', bg)?.entries);
  return (
    <>
      {lore && <p className="lead">{lore}</p>}
      <div className="entries">
        <Entries entries={bg.entries} view={view} />
      </div>
    </>
  );
}
