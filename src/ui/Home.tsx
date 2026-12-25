import { useState } from 'react';
import { DEFAULT_IMAGE_URL } from '../data/loader';
import type { DataView } from '../data/view';
import { Art } from './Art';
import type { UiPrefs } from './context';
import { Icon } from './Icon';
import { ABILITY_METHOD_LABELS, EDITION_LABELS, type Edition, type Settings } from '../model/settings';

interface Props {
  ui: UiPrefs;
  view: DataView | null;
  loading: boolean;
  progress: { done: number; total: number };
  /** Settings the next new character will start with (edition, books, rules). */
  draft: Settings;
  onEdition: (ed: Edition) => void;
  hasCharacter: boolean;
  characterName?: string;
  onStart: () => void;
  onCustomize: () => void;
  onContinue: () => void;
  onFile: (f: File) => void;
}

const EDITIONS: Edition[] = ['2024', '2014'];
const coverId = (ed: Edition) => (ed === '2024' ? 'XPHB' : 'PHB');
const HP_LABELS = { average: 'Average HP', roll: 'Rolled HP', max: 'Maximum HP', manual: 'Manual HP' } as const;

export function Home({ ui, view, loading, progress, draft, onEdition, hasCharacter, characterName, onStart, onCustomize, onContinue, onFile }: Props) {
  const [tab, setTab] = useState<'new' | 'continue'>(hasCharacter ? 'continue' : 'new');
  const [over, setOver] = useState(false);
  const img = (p: string) => ({ url: (view?.imageUrl ?? DEFAULT_IMAGE_URL).replace(/\/+$/, '') + '/' + p });
  const pct = Math.round((progress.done / Math.max(1, progress.total)) * 100);
  const n = draft.sources.length;
  const summary = [
    `${n} book${n === 1 ? '' : 's'}`,
    draft.homebrew.length ? `${draft.homebrew.length} homebrew` : 'No homebrew',
    ABILITY_METHOD_LABELS[draft.abilityMethod].split(' (')[0],
    HP_LABELS[draft.hpMethod],
  ].join(' · ');

  return (
    <section className="home">
      <Art className="home-art" art={img(`covers/${coverId(draft.edition)}.webp`)} show={ui.showArt} />
      <div className="home-in">
        <h1>Forge Your Hero</h1>
        <p className="lede">Build a D&amp;D 5e character step by step. Nothing is saved online: download your character as a PDF or JSON file, and upload it again any time to edit or level up.</p>

        <div className="tcard">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'on' : ''} onClick={() => setTab('new')}>
              New character
            </button>
            <button role="tab" aria-selected={tab === 'continue'} className={tab === 'continue' ? 'on' : ''} onClick={() => setTab('continue')}>
              Continue or level up
            </button>
          </div>

          {tab === 'new' ? (
            <div className="tbody">
              <div className="covers-pick" role="radiogroup" aria-label="Rules edition">
                {EDITIONS.map((ed) => (
                  <button key={ed} role="radio" aria-checked={draft.edition === ed} className={`cp ${draft.edition === ed ? 'on' : ''}`} onClick={() => onEdition(ed)}>
                    <Art className="im" art={img(`covers/${coverId(ed)}.webp`)} show={ui.showArt} mono={EDITION_LABELS[ed]}>
                      <span className="ck">✓</span>
                    </Art>
                    <b>{EDITION_LABELS[ed]}</b>
                    <small>Player's Handbook ({ed})</small>
                  </button>
                ))}
              </div>
              <div className="sumline">
                <span className="t">{summary}</span>
                <button className="link" onClick={onCustomize} disabled={loading}>
                  Customize
                </button>
              </div>
              {loading ? (
                <div className="home-load">
                  <div className="row">
                    <b>Loading game data…</b>
                    <span className="spacer" />
                    <span className="muted small">{pct}%</span>
                  </div>
                  <div className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              ) : (
                <button className="btn big" disabled={!n} onClick={onStart}>
                  Start creating →
                </button>
              )}
            </div>
          ) : (
            <div className="tbody">
              {hasCharacter && (
                <button className="btn" onClick={onContinue}>
                  Continue {characterName || 'current character'} →
                </button>
              )}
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
                  <Icon name="scroll-unfurled" />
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
          )}
        </div>
      </div>
    </section>
  );
}
