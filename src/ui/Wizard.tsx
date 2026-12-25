import { useEffect, useState } from 'react';
import { ABILITY_METHOD_LABELS, type Edition } from '../model/settings';
import { type WizardStep, stepOrder } from '../model/steps';
import { useApp } from './context';
import { Icon } from './Icon';
import { StepTodo, StepTodoPhone } from './StepTodo';
import { Summary } from './Summary';
import { AbilitiesStep } from './steps/AbilitiesStep';
import { BackgroundStep } from './steps/BackgroundStep';
import { ClassesStep } from './steps/ClassesStep';
import { DetailsStep } from './steps/DetailsStep';
import { EquipmentStep } from './steps/EquipmentStep';
import { ReviewStep } from './steps/ReviewStep';
import { SpeciesStep } from './steps/SpeciesStep';
import { SpellsStep } from './steps/SpellsStep';

const STEP_INFO: Record<WizardStep, { label: string; icon: string }> = {
  species: { label: 'Species', icon: 'dragon-head' },
  class: { label: 'Classes & Levels', icon: 'crossed-swords' },
  background: { label: 'Background', icon: 'castle' },
  abilities: { label: 'Abilities', icon: 'dice-twenty-faces-twenty' },
  spells: { label: 'Spells', icon: 'spell-book' },
  equipment: { label: 'Equipment', icon: 'knapsack' },
  details: { label: 'Details', icon: 'quill-ink' },
  review: { label: 'Review & export', icon: 'scroll-unfurled' },
};

/** The wizard's pages, in the order of the edition's rulebook. */
export const stepsFor = (edition: Edition) => stepOrder(edition).map((id) => ({ id, ...STEP_INFO[id] }));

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
  const steps = stepsFor(char.settings.edition);
  const idx = steps.findIndex((s) => s.id === step);
  const warnsFor = (id: WizardStep) => sheet.warnings.filter((w) => w.step === id);
  const isReview = step === 'review';
  const isPinned = pinned && !isReview;
  // The item menu opens from the Equipment page and, on phones, from the bottom bar.
  const [itemMenu, setItemMenu] = useState(false);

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
          {steps.map((s, i) => {
            const w = warnsFor(s.id).length;
            const cls = s.id === step ? 'cur' : !w && visited(i) ? 'done' : '';
            return (
              <button key={s.id} className={cls} onClick={() => go(s.id)} aria-current={s.id === step ? 'step' : undefined} title={s.label}>
                <span className="ic">
                  <Icon name={s.icon} />
                </span>
                {w > 0 ? <span className="badge">{w}</span> : cls === 'done' && <span className="badge ok">✓</span>}
                <span className="lbl">
                  {s.label}
                  <small>{sub[s.id]}</small>
                </span>
              </button>
            );
          })}
          <div className="sep" />
          <button onClick={openSettings} title="Settings">
            <span className="ic">
              <Icon name="cog" />
            </span>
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
        <div className={`wm-head on-${step}`}>
          <h1>{steps[idx].label}</h1>
        </div>
        <div className="step-body">
          {step === 'species' && <SpeciesStep />}
          {step === 'class' && <ClassesStep />}
          {step === 'background' && <BackgroundStep />}
          {step === 'abilities' && <AbilitiesStep />}
          {step === 'spells' && <SpellsStep />}
          {step === 'equipment' && <EquipmentStep menu={itemMenu} setMenu={setItemMenu} />}
          {step === 'details' && <DetailsStep />}
          {step === 'review' && <ReviewStep />}
        </div>
        <div className="footbar">
          {idx > 0 && (
            <button className="btn secondary" onClick={() => go(steps[idx - 1].id)}>
              ← {steps[idx - 1].label}
            </button>
          )}
          {!isReview && <StepTodo key={step} step={step} />}
          <div className="spacer" />
          <span className="folio" aria-hidden="true">
            Chapter {idx + 1} <b>{steps[idx].label}</b> <i>{idx + 1}</i>
          </span>
          {idx < steps.length - 1 && (
            <button className="btn" onClick={() => go(steps[idx + 1].id)}>
              {steps[idx + 1].label} →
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
              <button className="link pin" onClick={() => setPinned(!pinned)} title="Keep the summary open beside the page on wide screens">
                {pinned ? 'Unpin' : 'Pin'}
              </button>
            )}
            <button
              className="ts-x"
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
      <div className={`m-sum ${step === 'equipment' ? 'up' : ''}`}>
        <button className="main" onClick={() => setDrawerOpen(true)}>
          <b>{char.details.name || 'Your character'}</b>
          <span className="st">
            {char.levels.length > 0 && (
              <>
                AC <b>{sheet.ac}</b> HP <b>{sheet.hpMax}</b>
              </>
            )}
          </span>
        </button>
        {!isReview && <StepTodoPhone key={step} step={step} />}
      </div>
      <nav className="m-nav" aria-label="Step navigation">
        <button className="btn secondary sm" disabled={idx === 0} onClick={() => go(steps[idx - 1].id)} aria-label="Previous step">
          ←
        </button>
        {/* On the Equipment page they sit in a row of their own, above the buttons. */}
        <div className="dots">
          {steps.map((s) => (
            <button key={s.id} className={s.id === step ? 'on' : warnsFor(s.id).length ? 'w' : ''} onClick={() => go(s.id)} aria-label={s.label} />
          ))}
        </div>
        {step === 'equipment' && (
          <button className="btn sm grow" onClick={() => setItemMenu(true)}>
            <i aria-hidden="true">+</i> Add items
          </button>
        )}
        {idx < steps.length - 1 && (
          <button className="btn sm" onClick={() => go(steps[idx + 1].id)}>
            Next →
          </button>
        )}
      </nav>
    </div>
  );
}
