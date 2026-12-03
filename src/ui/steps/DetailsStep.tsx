import type { Details } from '../../model/character';
import { useApp } from '../context';
import { PortraitArt } from '../Summary';

const ALIGNMENTS = ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil', 'Unaligned'];

export function DetailsStep() {
  const { char, setChar } = useApp();
  const d = char.details;
  const set = (k: keyof Details, v: string | undefined) => setChar((c) => ({ ...c, details: { ...c.details, [k]: v } }));
  const field = (k: keyof Details, label: string, cls = '', area = false) => (
    <label className={`field ${cls}`}>
      {label}
      {area ? <textarea className="input" value={(d[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} /> : <input className="input" value={(d[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} />}
    </label>
  );
  return (
    <div className="stack">
      <div className="panel pad">
        <div className="form-grid">
          {field('name', 'Character name', 'half')}
          {field('playerName', 'Player name')}
          <label className="field">
            Alignment
            <select className="input" value={d.alignment} onChange={(e) => set('alignment', e.target.value)}>
              <option value="">—</option>
              {ALIGNMENTS.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          {field('xp', 'Experience points')}
          {field('faction', 'Faction')}
          {field('age', 'Age')}
          {field('height', 'Height')}
          {field('weight', 'Weight')}
          {field('eyes', 'Eyes')}
          {field('skin', 'Skin')}
          {field('hair', 'Hair')}
        </div>
      </div>
      <div className="panel pad">
        <h3>Portrait</h3>
        <p className="small muted">Shown in the summary and placed in the Character Image box of your PDF sheet.</p>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 200 }}>
            <PortraitArt className="portrait" edit />
          </div>
          {d.portrait && (
            <button className="btn xs secondary" onClick={() => set('portrait', undefined)}>
              Remove portrait
            </button>
          )}
        </div>
      </div>
      <div className="panel pad">
        <div className="form-grid">
          {field('personality', 'Personality traits', 'half', true)}
          {field('ideals', 'Ideals', '', true)}
          {field('bonds', 'Bonds', 'half', true)}
          {field('flaws', 'Flaws', '', true)}
          {field('backstory', 'Backstory', 'wide', true)}
          {field('allies', 'Allies & organizations', 'half', true)}
          {field('notes', 'Treasure & notes', '', true)}
        </div>
      </div>
    </div>
  );
}
