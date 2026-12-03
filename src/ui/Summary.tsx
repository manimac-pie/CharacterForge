import { useRef } from 'react';
import { ABILITIES, signed, titleCase } from '../data/util';
import { loadPortrait } from '../io/portrait';
import { Art, fluffArt, initials } from './Art';
import { useApp } from './context';
import type { StepId } from '../rules/types';
import { focusChoice } from './focus';

export function useSpeciesArt() {
  const { view, sheet } = useApp();
  return fluffArt(view, 'race', sheet.analysis.species) ?? fluffArt(view, 'race', sheet.analysis.speciesBase);
}

export function PortraitArt({ className, edit }: { className: string; edit?: boolean }) {
  const { char, setChar, ui } = useApp();
  const speciesArt = useSpeciesArt();
  const input = useRef<HTMLInputElement>(null);
  const art = char.details.portrait ? { url: char.details.portrait } : speciesArt;
  return (
    <Art art={art} show={!!char.details.portrait || ui.showArt} mono={initials(char.details.name) || '?'} className={`fade ${className}`}>
      {edit && (
        <>
          <button className="change" onClick={() => input.current?.click()}>
            ⇪ {char.details.portrait ? 'Change portrait' : 'Upload portrait'}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const url = await loadPortrait(f);
              setChar((c) => ({ ...c, details: { ...c.details, portrait: url } }));
              e.target.value = '';
            }}
          />
        </>
      )}
    </Art>
  );
}

export function Summary({ onGo }: { onGo?: (s: StepId) => void }) {
  const { char, sheet, goStep } = useApp();
  const jump = (step: StepId, text: string) => {
    (onGo ?? goStep)(step);
    const spec = sheet.analysis.specs.find((x) => `${x.section}: ${x.label}` === text);
    if (spec) setTimeout(() => focusChoice(spec.id), 120);
  };
  const s = sheet;
  const hasClass = char.levels.length > 0;
  const subtitle = [s.speciesLine, s.classLine, s.backgroundLine].filter(Boolean).join(' · ');
  const slotText = s.slots
    .map((n, i) => (n ? `${['1st', '2nd', '3rd'][i] ?? `${i + 1}th`} ${'●'.repeat(n)}` : ''))
    .filter(Boolean)
    .join(' · ');
  const profSkills = s.skills.filter((x) => x.prof).map((x) => titleCase(x.name) + (x.expertise ? ' ★' : ''));

  return (
    <div>
      <PortraitArt className="portrait" edit />
      <div className="sum-body">
        <div className="sum-name">{char.details.name || 'Unnamed hero'}</div>
        <div className="muted small">{subtitle || 'Start by choosing a species'}</div>
        <div className="abil">
          {ABILITIES.map((a) => (
            <div className="ab" key={a}>
              <small>{a.toUpperCase()}</small>
              <b>{s.abilities[a].score}</b>
              <span>{signed(s.abilities[a].mod)}</span>
            </div>
          ))}
        </div>
        {hasClass && (
          <div className="vitals">
            <div className="vital" title={s.acNote}>
              <small>AC</small>
              <b>{s.ac}</b>
            </div>
            <div className="vital">
              <small>HP</small>
              <b>{s.hpMax}</b>
            </div>
            <div className="vital">
              <small>Speed</small>
              <b>{s.speed.split(',')[0].replace(' ft', '')}</b>
            </div>
            <div className="vital">
              <small>Prof</small>
              <b>{signed(s.profBonus)}</b>
            </div>
          </div>
        )}
        {(slotText || s.pact) && (
          <div className="sum-sec">
            <h4>Spell slots</h4>
            {slotText}
            {s.pact && (
              <div>
                Pact: {s.pact.count} × level {s.pact.level}
              </div>
            )}
          </div>
        )}
        {profSkills.length > 0 && (
          <div className="sum-sec">
            <h4>Skills</h4>
            {profSkills.join(', ')}
          </div>
        )}
        {s.warnings.length > 0 && (
          <div className="sum-sec">
            <h4>To do ({s.warnings.length})</h4>
            <div className="warnbox" style={{ marginTop: 4 }}>
              {s.warnings.slice(0, 8).map((w, i) => (
                <button key={i} onClick={() => jump(w.step, w.text)}>
                  • {w.text}
                </button>
              ))}
              {s.warnings.length > 8 && <div>…and {s.warnings.length - 8} more</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
