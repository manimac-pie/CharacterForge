/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from 'react';
import { HOMEBREW_URL, type SourceInfo, fetchJson, homebrewLabel } from '../data/loader';

/** Homebrew content types that matter for building a character. */
const CHAR_PROPS = ['race', 'subrace', 'class', 'subclass', 'background', 'feat', 'optionalfeature', 'spell'];
const PROP_LABEL: Record<string, string> = {
  race: 'species',
  subrace: 'subraces',
  class: 'classes',
  subclass: 'subclasses',
  background: 'backgrounds',
  feat: 'feats',
  optionalfeature: 'options',
  spell: 'spells',
};

interface IndexEntry {
  path: string;
  label: string;
  names: string[];
  props: string[];
  search: string;
}

async function loadIndex(): Promise<IndexEntry[]> {
  const [meta, props] = await Promise.all([fetchJson(`${HOMEBREW_URL}_generated/index-meta.json`), fetchJson(`${HOMEBREW_URL}_generated/index-props.json`)]);
  const byPath = new Map<string, Set<string>>();
  for (const [prop, files] of Object.entries(props as Record<string, Record<string, string>>)) {
    if (!CHAR_PROPS.includes(prop)) continue;
    for (const path of Object.keys(files)) {
      if (!byPath.has(path)) byPath.set(path, new Set());
      byPath.get(path)!.add(prop);
    }
  }
  const out: IndexEntry[] = [];
  for (const [path, p] of byPath) {
    const file = path.split('/').pop()!;
    const m = (meta as Record<string, any>)[file] ?? {};
    const names: string[] = m.n ?? [];
    const label = homebrewLabel(path);
    out.push({ path, label, names, props: [...p], search: `${label} ${names.join(' ')} ${(m.a ?? []).join(' ')}`.toLowerCase() });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

interface Props {
  homebrew: string[];
  onChange: (list: string[]) => void;
  sources: SourceInfo[];
  loading: boolean;
  errors: string[];
}

export function HomebrewPanel({ homebrew, onChange, sources, loading, errors }: Props) {
  const [index, setIndex] = useState<IndexEntry[] | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [url, setUrl] = useState('');

  useEffect(() => {
    loadIndex()
      .then(setIndex)
      .catch((e) => setIndexError(e instanceof Error ? e.message : String(e)));
  }, []);

  const results = useMemo(() => {
    if (!index || q.trim().length < 2) return [];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return index.filter((e) => terms.every((t) => e.search.includes(t))).slice(0, 30);
  }, [index, q]);

  const add = (entry: string) => !homebrew.includes(entry) && onChange([...homebrew, entry]);
  const remove = (entry: string) => onChange(homebrew.filter((x) => x !== entry));

  return (
    <div className="panel pad">
      <div className="sec-title">
        <h3>Homebrew &amp; third-party</h3>
        {loading && <span className="muted small">Loading…</span>}
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        Books like <i>The Crooked Moon</i> from 5etools' community homebrew collection. Quality varies by conversion; content belongs to its publishers and is loaded from that collection, not stored in this site.
      </p>

      {homebrew.length > 0 && (
        <ul className="inv" style={{ marginBottom: 12 }}>
          {homebrew.map((entry) => {
            const srcs = sources.filter((s) => s.brew === entry);
            const err = errors.find((e) => e.startsWith(homebrewLabel(entry)));
            return (
              <li key={entry}>
                <div style={{ flex: 1 }}>
                  <b>{homebrewLabel(entry)}</b>
                  <div className="xs muted">
                    {err ? <span style={{ color: 'var(--warn)' }}>{err}</span> : srcs.length ? srcs.map((s) => s.name).join(' · ') : loading ? 'Loading…' : 'No books found in this file'}
                  </div>
                </div>
                <button className="btn xs secondary" onClick={() => remove(entry)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <input className="input" placeholder={index ? `Search ${index.length} homebrew files (e.g. "crooked moon")…` : 'Loading the homebrew index…'} value={q} onChange={(e) => setQ(e.target.value)} disabled={!index} />
      {indexError && <div className="warnbox">Couldn't load the homebrew index: {indexError}</div>}
      {results.length > 0 && (
        <ul className="inv" style={{ marginTop: 8, maxHeight: 320, overflow: 'auto' }}>
          {results.map((r) => {
            const added = homebrew.includes(r.path);
            return (
              <li key={r.path}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>{r.names.length ? r.names.join(' · ') : r.label}</div>
                  <div className="xs muted">
                    {r.label} · {r.props.map((p) => PROP_LABEL[p] ?? p).join(', ')}
                  </div>
                </div>
                <button className={`btn xs ${added ? 'secondary' : ''}`} onClick={() => (added ? remove(r.path) : add(r.path))}>
                  {added ? 'Remove' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.trim().length >= 2 && index && !results.length && <p className="small muted">No homebrew with character options matches "{q}".</p>}

      <div className="row" style={{ marginTop: 12 }}>
        <input className="input" placeholder="…or paste a link to a 5etools homebrew .json" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button
          className="btn sm secondary"
          disabled={!/^https?:\/\/.+/i.test(url.trim())}
          onClick={() => {
            add(url.trim());
            setUrl('');
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}
