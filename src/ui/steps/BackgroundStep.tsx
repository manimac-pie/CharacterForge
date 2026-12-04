import { useState } from 'react';
import { stripTags } from '../../data/tags';
import { Art, fluffArt } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { MasterList, StepChoices, sourceName } from './common';

export function BackgroundStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [tab, setTab] = useState<'details' | 'lore'>('details');
  const bg = sheet.analysis.background;
  const art = fluffArt(view, 'background', bg);
  const fluff = view.fluffOf('background', bg);
  const skillsOf = (b: { skillProficiencies?: Record<string, unknown>[] }) =>
    Object.keys(b.skillProficiencies?.[0] ?? {})
      .filter((k) => k !== 'choose' && !k.startsWith('any'))
      .map((k) => stripTags(k).replace(/\b\w/g, (c) => c.toUpperCase()))
      .join(', ');

  return (
    <div className="split">
      <MasterList
        list={view.backgrounds}
        selected={char.background}
        onPick={(ref) => setChar((c) => ({ ...c, background: ref }))}
        placeholder="backgrounds"
        art={(b) => fluffArt(view, 'background', b)}
        sub={(b) => skillsOf(b) || sourceName(view, b.source)}
      />
      {bg ? (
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
      ) : (
        <div className="panel pad muted">Choose a background from the list.</div>
      )}
    </div>
  );
}
