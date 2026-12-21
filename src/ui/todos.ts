import type { WizardStep } from '../App';
import { useApp } from './context';
import { focusChoice } from './focus';

type Sheet = ReturnType<typeof useApp>['sheet'];

export interface Todo {
  /** Full warning text (shown as a tooltip). */
  text: string;
  /** Short label for the bar and list. */
  short: string;
  /** Scroll to the choice that resolves it. */
  go: () => void;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Shorter labels: "Rogue 1: Weapon Mastery: Choose 2 kinds of weapons for Weapon Mastery" → "Weapon Mastery: choose 2 kinds of weapons".
 * The class name is kept only when the character has more than one class.
 */
export function shortTodo(text: string, classNames: string[]): string {
  let t = text.replace(/: starting proficiencies(?=:)/i, '');
  let who = '';
  for (const n of classNames) {
    const m = new RegExp(`^${esc(n)}(?: \\d+)?: `).exec(t);
    if (m) {
      who = n;
      t = t.slice(m[0].length);
      break;
    }
  }
  const dup = /^([^:]+): (.+?) for \1(?: \([^)]*\))?$/.exec(t);
  if (dup) t = `${dup[1]}: ${dup[2].charAt(0).toLowerCase()}${dup[2].slice(1)}`;
  t = t.replace(/ \([^)]*\)$/, '');
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 64) t = t.slice(0, 63).trimEnd() + '…';
  return classNames.length > 1 && who ? `${who} · ${t}` : t;
}

/** "Ranger: choose a Ranger Subclass" → the subclass choice on that class's timeline row. */
function subclassTarget(text: string, sheet: Sheet): string | undefined {
  const m = /^(.+?): choose a /.exec(text);
  const st = m ? sheet.analysis.classes.find((c) => c.cls.name === m[1]) : undefined;
  return st ? `subclass:${st.ref}` : undefined;
}

export function useStepTodos(step: WizardStep): Todo[] {
  const { sheet } = useApp();
  const classNames = [...new Set(sheet.analysis.classes.map((c) => String(c.cls.name)))];
  return sheet.warnings
    .filter((w) => w.step === step)
    .map((w) => {
      const spec = sheet.analysis.specs.find((s) => s.id === w.spec || `${s.section}: ${s.label}` === w.text);
      const target = spec?.id ?? subclassTarget(w.text, sheet);
      return {
        text: w.text,
        short: shortTodo(w.text, classNames),
        go: () => (target ? focusChoice(target) : window.scrollTo({ top: 0, behavior: 'smooth' })),
      };
    });
}
