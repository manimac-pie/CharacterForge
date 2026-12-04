import { useEffect } from 'react';
import type { WizardStep } from '../App';
import { ABILITY_METHOD_LABELS } from '../model/settings';
import { useApp } from './context';
import { focusChoice } from './focus';
import { Summary } from './Summary';
import { AbilitiesStep } from './steps/AbilitiesStep';
import { BackgroundStep } from './steps/BackgroundStep';
import { ClassesStep } from './steps/ClassesStep';
import { DetailsStep } from './steps/DetailsStep';
import { EquipmentStep } from './steps/EquipmentStep';
import { ReviewStep } from './steps/ReviewStep';
import { SpeciesStep } from './steps/SpeciesStep';
import { SpellsStep } from './steps/SpellsStep';

export const STEPS: { id: WizardStep; label: string; icon: string }[] = [
  { id: 'species', label: 'Species', icon: '✧' },
  { id: 'class', label: 'Classes & Levels', icon: '⚔' },
  { id: 'background', label: 'Background', icon: '❖' },
  { id: 'abilities', label: 'Abilities', icon: '◈' },
  { id: 'spells', label: 'Spells', icon: '✦' },
  { id: 'equipment', label: 'Equipment', icon: '⚒' },
  { id: 'details', label: 'Details', icon: '✎' },
  { id: 'review', label: 'Review & export', icon: '☰' },
];

interface Props {
  step: WizardStep;
  setStep: (s: WizardStep) => void;
  drawerOpen: boolean;
  setDrawerOpen: (o: boolean) => void;
  pinned: boolean;
  setPinned: (p: boolean) => void;
  openSettings: () => void;
}

export function Wizard({ step, setStep, drawerOpen, setDrawerOpen, pinned, setPinned, openSettings }: Props) {
  const { sheet, char } = useApp();
  const idx = STEPS.findIndex((s) => s.id === step);
  const warnsFor = (id: WizardStep) => sheet.warnings.filter((w) => w.step === id);
  const stepWarnings = warnsFor(step);
  const isReview = step === 'review';
  const isPinned = pinned && !isReview;

  // Close the drawer with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setDrawerOpen]);

  const spellsLeft = warnsFor('spells').length;
  const sub: Record<string, string> = {
    species: sheet.speciesLine || 'Not chosen yet',
    class: sheet.classLine || 'Not chosen yet',
    background: sheet.backgroundLine || 'Not chosen yet',
    abilities: ABILITY_METHOD_LABELS[char.abilities.method].split(' (')[0],
    spells: spellsLeft ? `${spellsLeft} to choose` : sheet.spellcasting.length ? 'Done' : 'No spells yet',
    equipment: char.settings.startingGear === 'gold' ? 'Starting gold' : 'Starting equipment',
    details: char.details.name || 'Name, look, story',
    review: 'PDF · JSON',
  };
  const visited = (i: number) => i < idx;

  const go = (s: WizardStep) => {
    setStep(s);
    if (!isPinned) setDrawerOpen(false);
  };

  return (
    <div className={`wiz ${isPinned ? 'pinned' : ''}`}>
      <aside className="rail">
        <nav aria-label="Steps">
          {STEPS.map((s, i) => {
            const w = warnsFor(s.id).length;
            const cls = s.id === step ? 'cur' : !w && visited(i) ? 'done' : '';
            return (
              <button key={s.id} className={cls} onClick={() => go(s.id)} aria-current={s.id === step ? 'step' : undefined} title={s.label}>
                <span className="ic">{cls === 'done' ? '✓' : s.icon}</span>
                {w > 0 && <span className="badge">{w}</span>}
                <span className="lbl">
                  {s.label}
                  <small>{sub[s.id]}</small>
                </span>
              </button>
            );
          })}
          <div className="sep" />
          <button onClick={openSettings} title="Settings">
            <span className="ic">⚙</span>
            <span className="lbl">
              Settings
              <small>
                {char.settings.edition} rules · {char.settings.sources.length} books
              </small>
            </span>
          </button>
        </nav>
      </aside>

      <main className="wmain">
        <div className="wm-head">
          <h1>{STEPS[idx].label}</h1>
        </div>
        {!isReview && <TodoStrip step={step} />}
        <div className="step-body">
          {step === 'species' && <SpeciesStep />}
          {step === 'class' && <ClassesStep />}
          {step === 'background' && <BackgroundStep />}
          {step === 'abilities' && <AbilitiesStep />}
          {step === 'spells' && <SpellsStep />}
          {step === 'equipment' && <EquipmentStep />}
          {step === 'details' && <DetailsStep />}
          {step === 'review' && <ReviewStep />}
        </div>
        <div className="footbar">
          {idx > 0 && (
            <button className="btn secondary" onClick={() => go(STEPS[idx - 1].id)}>
              ← {STEPS[idx - 1].label}
            </button>
          )}
          {!isReview && (
            <span className="left">
              {stepWarnings.length ? (
                <>
                  <b>
                    {stepWarnings.length} thing{stepWarnings.length > 1 ? 's' : ''}
                  </b>{' '}
                  left on this step
                </>
              ) : (
                <b className="ok">✓ Nothing left on this step</b>
              )}
            </span>
          )}
          <div className="spacer" />
          {idx < STEPS.length - 1 && (
            <button className="btn" onClick={() => go(STEPS[idx + 1].id)}>
              {STEPS[idx + 1].label} →
            </button>
          )}
        </div>
      </main>

      <div className={`drawer-dim ${drawerOpen ? 'on' : ''}`} onClick={() => setDrawerOpen(false)} />
      <aside className={`drawer ${drawerOpen || isPinned ? 'open' : ''}`} aria-label="Character summary" aria-hidden={!(drawerOpen || isPinned)}>
        <div className="panel">
          <div className="dr-head">
            <h3>Character</h3>
            <div className="spacer" />
            {!isReview && (
              <button className="btn xs secondary pin" onClick={() => setPinned(!pinned)} title="Keep the summary open beside the page on wide screens">
                📌 {pinned ? 'Unpin' : 'Pin'}
              </button>
            )}
            <button
              className="btn xs secondary"
              onClick={() => {
                setDrawerOpen(false);
                setPinned(false);
              }}
              aria-label="Close summary"
            >
              ✕
            </button>
          </div>
          <Summary onGo={(s) => go(s)} />
        </div>
      </aside>

      {/* phone: summary bar + bottom navigation */}
      <button className="m-sum" onClick={() => setDrawerOpen(true)}>
        <b>{char.details.name || 'Your character'}</b>
        <span className="st">
          {char.levels.length > 0 && (
            <>
              AC <b>{sheet.ac}</b> HP <b>{sheet.hpMax}</b>
            </>
          )}
          {sheet.warnings.length > 0 && (
            <>
              ⚠ <b>{sheet.warnings.length}</b>
            </>
          )}
        </span>
      </button>
      <nav className="m-nav" aria-label="Step navigation">
        <button className="btn secondary sm" disabled={idx === 0} onClick={() => go(STEPS[idx - 1].id)} aria-label="Previous step">
          ←
        </button>
        <div className="dots">
          {STEPS.map((s) => (
            <button key={s.id} className={s.id === step ? 'on' : warnsFor(s.id).length ? 'w' : ''} onClick={() => go(s.id)} aria-label={s.label} />
          ))}
        </div>
        <button className="btn sm" disabled={idx === STEPS.length - 1} onClick={() => go(STEPS[idx + 1].id)}>
          {idx < STEPS.length - 1 ? 'Next →' : 'Done'}
        </button>
      </nav>
    </div>
  );
}

/** "To do on this step" chips; clicking one jumps to that choice. */
function TodoStrip({ step }: { step: WizardStep }) {
  const { sheet } = useApp();
  const warnings = sheet.warnings.filter((w) => w.step === step);
  if (!warnings.length) return null;
  const specFor = (text: string) => sheet.analysis.specs.find((s) => `${s.section}: ${s.label}` === text);
  return (
    <div className="todo" role="status">
      To do on this step:
      {warnings.slice(0, 8).map((w, i) => {
        const spec = specFor(w.text);
        return (
          <button key={i} onClick={() => (spec ? focusChoice(spec.id) : subclassTarget(w.text, sheet) ? focusChoice(subclassTarget(w.text, sheet)!) : window.scrollTo({ top: 0, behavior: 'smooth' }))}>
            {shorten(w.text)}
          </button>
        );
      })}
      {warnings.length > 8 && <span>+{warnings.length - 8} more</span>}
    </div>
  );
}

/** "Ranger: choose a Ranger Subclass" → the subclass choice on that class's timeline row. */
function subclassTarget(text: string, sheet: ReturnType<typeof useApp>['sheet']): string | undefined {
  const m = /^(.+?): choose a /.exec(text);
  const st = m ? sheet.analysis.classes.find((c) => c.cls.name === m[1]) : undefined;
  return st ? `subclass:${st.ref}` : undefined;
}

function shorten(text: string): string {
  return text.replace(/: starting proficiencies/, '').replace(/^(.{70}).+$/, '$1…');
}
