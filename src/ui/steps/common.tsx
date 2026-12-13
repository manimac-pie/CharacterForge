import { useMemo, useState } from 'react';
import type { DataView } from '../../data/view';
import type { Any } from '../../data/util';
import type { StepId } from '../../rules/types';
import { ChoiceList } from '../Choice';
import { useApp } from '../context';

export function sourceName(view: DataView, id: string): string {
  return view.data.sources.find((s) => s.id === id)?.name ?? id;
}

/** Short label for a source: the abbreviation for homebrew ("TCM'24"), the id for official books. */
export function sourceAbbr(view: DataView, id: string): string {
  return view.data.sources.find((s) => s.id === id)?.abbreviation ?? id;
}

export function StepChoices({ step, filter, emptyText }: { step: StepId; filter?: (id: string) => boolean; emptyText?: string }) {
  const { sheet } = useApp();
  const specs = sheet.analysis.specs.filter((s) => s.step === step && (!filter || filter(s.id)));
  return <ChoiceList specs={specs} emptyText={emptyText} />;
}

/** Search + source filter for entity lists. */
export function useEntityFilter(list: Any[]) {
  const [q, setQ] = useState('');
  const [src, setSrc] = useState('');
  const sources = useMemo(() => [...new Set(list.map((e) => String(e.source)))].sort(), [list]);
  const filtered = list.filter((e) => (!q || e.name.toLowerCase().includes(q.toLowerCase())) && (!src || e.source === src));
  return { q, setQ, src, setSrc, sources, filtered };
}

/** Effects the app applied automatically from 5etools' structured data. */
export function AppliedList({ items, title = 'Applied automatically' }: { items: { from: string; text: string }[]; title?: string }) {
  if (!items.length) return null;
  return (
    <div className="applied">
      <div className="xs muted">{title}</div>
      <ul>
        {items.map((a, i) => (
          <li key={i}>
            ✦ {a.text} <span className="muted xs">· {a.from.replace(/^.*?: /, '')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
