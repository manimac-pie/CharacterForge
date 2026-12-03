import { refOf } from '../../data/util';
import { Art, fluffArt } from '../Art';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { StepChoices, sourceAbbr, sourceName, useEntityFilter } from './common';

export function BackgroundStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const f = useEntityFilter(view.backgrounds);
  const bg = sheet.analysis.background;
  const art = fluffArt(view, 'background', bg);

  return (
    <div className="list-layout">
      <div className="panel plist">
        <div className="search">
          <input className="input" placeholder="Search backgrounds…" value={f.q} onChange={(e) => f.setQ(e.target.value)} />
        </div>
        <ul>
          {f.filtered.map((b) => {
            const ref = refOf(b);
            return (
              <li key={ref}>
                <button className={char.background === ref ? 'on' : ''} onClick={() => setChar((c) => ({ ...c, background: ref }))}>
                  {b.name}
                  <span className="src">{sourceAbbr(view, b.source)}</span>
                </button>
              </li>
            );
          })}
          {!f.filtered.length && <li className="muted small" style={{ padding: 10 }}>No backgrounds match.</li>}
        </ul>
      </div>
      {bg ? (
        <div className="panel detail">
          {ui.showArt && art && <Art className="detail-art" fade credit art={art} show />}
          <div className={`detail-body ${ui.showArt && art ? '' : 'noart'}`}>
            <h2>{bg.name}</h2>
            <div className="row wrap" style={{ marginTop: 6 }}>
              <span className="tag acc">{sourceName(view, bg.source)}</span>
            </div>
            <div style={{ marginTop: 12 }}>
              <Lore fluff={view.fluffOf('background', bg)} view={view} />
            </div>
            <StepChoices step="background" />
            <div className="entries" style={{ marginTop: 16 }}>
              <Entries entries={bg.entries} view={view} />
            </div>
          </div>
        </div>
      ) : (
        <div className="panel pad muted">Choose a background from the list.</div>
      )}
    </div>
  );
}
