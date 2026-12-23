/**
 * A box for typing a whole number. While you type, it shows exactly what you typed: emptying it or going past
 * the limit is fine mid-edit, and only numbers in range are passed on (so totals update as you go). Leaving the
 * box settles it: an empty box goes back to its value (or `emptyValue`, or nothing for `allowEmpty`), and a
 * number past a limit is brought within it.
 * Phones get the number pad; tapping in selects the number so typing replaces it; ↑/↓ step it on a keyboard.
 */
import { type InputHTMLAttributes, useState } from 'react';
import { type NumberRules, accepts, liveValue, settledValue } from './numberRules';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'type'> &
  Partial<NumberRules> & {
    value: number | undefined;
    onChange: (n: number | undefined) => void;
  };

export function NumberField({ value, onChange, min = 0, max = Infinity, allowEmpty, emptyValue, onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const rules: NumberRules = { min, max, allowEmpty, emptyValue };

  return (
    <input
      {...rest}
      type="text"
      // Negative numbers need a minus key, which the phone number pad doesn't have.
      inputMode={min < 0 ? 'text' : 'numeric'}
      autoComplete="off"
      value={draft ?? (value === undefined ? '' : String(value))}
      onChange={(e) => {
        const t = e.target.value;
        if (!accepts(t, rules)) return;
        setDraft(t);
        const n = liveValue(t, rules);
        if (n !== undefined) onChange(n);
      }}
      onFocus={(e) => {
        const el = e.currentTarget;
        // Phones move the caret after focusing, so select once that's done.
        setTimeout(() => el.select(), 0);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        if (draft !== null) {
          const s = settledValue(draft, value, rules);
          if (s !== value) onChange(s);
          setDraft(null);
        }
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          // Step from what's shown: the value, or what's typed so far.
          const from = (draft === null ? value : settledValue(draft, value, { ...rules, allowEmpty: false })) ?? min;
          const n = settledValue(String(from + (e.key === 'ArrowUp' ? 1 : -1)), value, rules)!;
          setDraft(String(n));
          onChange(n);
        }
        onKeyDown?.(e);
      }}
    />
  );
}
