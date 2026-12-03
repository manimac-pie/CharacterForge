import type { WizardStep } from '../App';
import { useApp } from './context';
import { Summary } from './Summary';
import { AbilitiesStep } from './steps/AbilitiesStep';
import { BackgroundStep } from './steps/BackgroundStep';
import { ClassesStep } from './steps/ClassesStep';
import { DetailsStep } from './steps/DetailsStep';
import { EquipmentStep } from './steps/EquipmentStep';
import { ReviewStep } from './steps/ReviewStep';
import { SpeciesStep } from './steps/SpeciesStep';
import { SpellsStep } from './steps/SpellsStep';

export const STEPS: { id: WizardStep; label: string }[] = [
  { id: 'species', label: 'Species' },
  { id: 'class', label: 'Classes & Levels' },
  { id: 'background', label: 'Background' },
  { id: 'abilities', label: 'Abilities' },
  { id: 'spells', label: 'Spells' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'details', label: 'Details' },
  { id: 'review', label: 'Review' },
];

export function Wizard({ step, setStep }: { step: WizardStep; setStep: (s: WizardStep) => void }) {
  const { sheet } = useApp();
  const idx = STEPS.findIndex((s) => s.id === step);
  const warnCount = (id: WizardStep) => sheet.warnings.filter((w) => w.step === id).length;
  const visited = (i: number) => i < idx;

  const nav = (
    <div className="wfoot">
      {idx > 0 ? (
        <button className="btn secondary" onClick={() => setStep(STEPS[idx - 1].id)}>
          ← {STEPS[idx - 1].label}
        </button>
      ) : (
        <span />
      )}
      {idx < STEPS.length - 1 && (
        <button className="btn" onClick={() => setStep(STEPS[idx + 1].id)}>
          {STEPS[idx + 1].label} →
        </button>
      )}
    </div>
  );

  return (
    <div className="wizard">
      <nav className="steps" aria-label="Steps">
        <ol>
          {STEPS.map((s, i) => {
            const w = warnCount(s.id);
            const cls = s.id === step ? 'cur' : w ? 'warn' : visited(i) ? 'done' : '';
            return (
              <li key={s.id} className={cls}>
                <button onClick={() => setStep(s.id)} title={w ? `${w} thing${w > 1 ? 's' : ''} left to choose` : undefined}>
                  <span className="n">{cls === 'done' ? '✓' : i + 1}</span>
                  {s.label}
                  {w > 0 && s.id !== step && <span className="tag warn" style={{ marginLeft: 'auto' }}>{w}</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="progress">
          <i style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} />
        </div>
      </nav>
      <main className="wmain">
        <div className="wm-head">
          <div>
            <div className="muted small">
              Step {idx + 1} of {STEPS.length}
            </div>
            <h1>{STEPS[idx].label}</h1>
          </div>
        </div>
        {step === 'species' && <SpeciesStep />}
        {step === 'class' && <ClassesStep />}
        {step === 'background' && <BackgroundStep />}
        {step === 'abilities' && <AbilitiesStep />}
        {step === 'spells' && <SpellsStep />}
        {step === 'equipment' && <EquipmentStep />}
        {step === 'details' && <DetailsStep />}
        {step === 'review' && <ReviewStep />}
        {nav}
      </main>
      <aside className="summary">
        <Summary />
      </aside>
    </div>
  );
}
