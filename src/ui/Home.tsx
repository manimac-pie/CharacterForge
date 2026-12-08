import { useState } from 'react';
import { DEFAULT_IMAGE_URL } from '../data/loader';
import type { DataView } from '../data/view';
import { Art } from './Art';
import type { UiPrefs } from './context';
import { EDITION_LABELS } from '../model/settings';

interface Props {
  ui: UiPrefs;
  view: DataView | null;
  loading: boolean;
  progress: { done: number; total: number };
  hasCharacter: boolean;
  characterName?: string;
  onNew: (edition: '2014' | '2024') => void;
  onContinue: () => void;
  onFile: (f: File) => void;
  onSettings: () => void;
}

export function Home({ ui, view, loading, progress, hasCharacter, characterName, onNew, onContinue, onFile, onSettings }: Props) {
  const [edition, setEdition] = useState<'2014' | '2024'>('2024');
  const [over, setOver] = useState(false);
  const img = (p: string) => ({ url: (view?.settings.imageUrl ?? DEFAULT_IMAGE_URL).replace(/\/+$/, '') + '/' + p });
  const pct = Math.round((progress.done / Math.max(1, progress.total)) * 100);

  return (
    <section>
      <div className="hero">
        <Art art={img('races/XPHB/148-05-022.elf-city.webp')} show={ui.showArt} />
        {ui.showArt && <span className="credit">Art: Jedd Chevrier</span>}
        <div className="hero-text">
          <h1>Forge Your Hero</h1>
          <p>Build a D&amp;D 5e character step by step. Nothing is saved online: download your character as a PDF or JSON file, and upload it again any time to edit or level up.</p>
        </div>
      </div>
      <div className="home-body">
        {loading && (
          <div className="panel pad" style={{ marginBottom: 20 }}>
            <div className="row">
              <b>Loading game data from 5etools…</b>
              <span className="spacer" />
              <span className="muted small">{pct}%</span>
            </div>
            <div className="bar">
              <i style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <div className="home-cards">
          <div className="panel home-card">
            <h2>New character</h2>
            <div className="muted small">Choose your rules. You can change books and options on the next screen.</div>
            <div className="edition-pick">
              {(['2024', '2014'] as const).map((ed) => (
                <button key={ed} className={`edcard ${edition === ed ? 'on' : ''}`} onClick={() => setEdition(ed)}>
                  <Art art={img(`covers/${ed === '2024' ? 'XPHB' : 'PHB'}.webp`)} show={ui.showArt} mono={EDITION_LABELS[ed]} />
                  <div>
                    <b>{EDITION_LABELS[ed]}</b>
                    <div className="xs muted">Player's Handbook ({ed})</div>
                  </div>
                </button>
              ))}
            </div>
            <div className="row wrap">
              <button className="btn" disabled={loading} onClick={() => onNew(edition)}>
                Start creating →
              </button>
              {hasCharacter && (
                <button className="btn secondary" onClick={onContinue}>
                  Continue {characterName || 'current character'}
                </button>
              )}
            </div>
          </div>
          <div className="panel home-card">
            <h2>Continue or level up</h2>
            <label
              className={`drop ${over ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) onFile(f);
              }}
            >
              <div>
                <span className="big">⇪</span>
                Drop a <b>.pdf</b> or <b>.json</b> here
                <br />
                <span className="small">or click to browse</span>
              </div>
              <input
                type="file"
                accept=".json,.pdf,application/json,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFile(f);
                  e.target.value = '';
                }}
              />
            </label>
            <div className="muted xs">PDFs downloaded from Character Forge have your full character inside them.</div>
          </div>
        </div>
        <div className="home-foot">
          <button className="btn ghost" onClick={onSettings} disabled={loading}>
            ⚙ Settings: books, rules &amp; options
          </button>
        </div>
      </div>
    </section>
  );
}
