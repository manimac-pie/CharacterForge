import { useEffect, useRef, useState } from 'react';
import type { WizardStep } from '../model/steps';
import { gearMissing, leftToChoose } from './choiceProgress';
import { useApp } from './context';
import { type Todo, useStepTodos } from './todos';

/** The list that pops up above the bar; closes on Escape, an outside click, or after picking an item. */
function TodoPop({ todos, onClose }: { todos: Todo[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest('[data-todo-toggle]')) onClose();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down);
    };
  }, [onClose]);
  return (
    <div className="todo-pop" ref={ref} role="menu">
      <div className="hd">To do on this step</div>
      {todos.map((t, i) => (
        <button
          key={i}
          role="menuitem"
          title={t.text}
          onClick={() => {
            onClose();
            t.go();
          }}
        >
          <span className="n">{i + 1}</span>
          {t.short}
        </button>
      ))}
    </div>
  );
}

/** Footer: "4 things left · Next: Choose 4 skills →"; the count opens the full list. Render with key={step} so the list closes on a step change. */
export function StepTodo({ step }: { step: WizardStep }) {
  const todos = useStepTodos(step);
  const { sheet, char, goStep } = useApp();
  const left = leftToChoose(sheet, char, step);
  const [open, setOpen] = useState(false);
  const missing = gearMissing(sheet, step);
  if (!todos.length && missing)
    return (
      <span className="left todo-foot">
        <button className="todo-next" onClick={() => goStep(missing)}>
          <span className="t">Choose a {missing}</span> →
        </button>
      </span>
    );
  if (!todos.length)
    return (
      <span className="left">
        <b className="ok">✓ All chosen</b>
      </span>
    );
  const n = left;
  return (
    <span className="left todo-foot">
      <button className="todo-count" data-todo-toggle aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <b>
          {n} to choose
        </b>{' '}
        <span className="caret">▴</span>
      </button>
      <span className="sep">·</span>
      <button className="todo-next" title={todos[0].text} onClick={todos[0].go}>
        <span className="t">{todos[0].short}</span> →
      </button>
      {open && <TodoPop todos={todos} onClose={() => setOpen(false)} />}
    </span>
  );
}

/** Phone: a "4 to do" button in the summary bar that opens the same list. */
export function StepTodoPhone({ step }: { step: WizardStep }) {
  const todos = useStepTodos(step);
  const { sheet, char } = useApp();
  const left = leftToChoose(sheet, char, step);
  const [open, setOpen] = useState(false);
  if (!todos.length) return null;
  return (
    <>
      <button className="m-todo" data-todo-toggle aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <b>{left} to choose</b> <span className="caret">▴</span>
      </button>
      {open && <TodoPop todos={todos} onClose={() => setOpen(false)} />}
    </>
  );
}
