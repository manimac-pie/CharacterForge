/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Renders 5etools "entries" (the book text) faithfully: paragraphs, named sections,
 * lists, tables, insets, and inline {@tags}. Linked words (rules, conditions, spells…) open their book text in a popover.
 */
import { Fragment, type ReactNode, createContext, useContext } from 'react';
import { refEntity } from '../data/featureRefs';
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import type { Any } from '../data/util';
import { MoreLabel } from './MoreLabel';
import { openTerm, termEntity } from './terms';

/**
 * When on (species traits), a list whose items all have names is shown as a table: the option's name, then its
 * text. The value is the first column's label, taken from the trait's name ("Gnomish Lineage" → "Lineage").
 */
const OptionTables = createContext<string | null>(null);
const optionLabel = (name?: string) => name?.match(/\b(Lineage|Ancestry|Legacy)\b/)?.[1] ?? 'Option';

const TAG_RE = /\{@(\w+)\s*((?:[^{}]|\{[^{}]*\})*?)\}/g;

export function flattenText(entries: any): string {
  const out: string[] = [];
  const walk = (n: any) => {
    if (n == null) return;
    if (typeof n === 'string') out.push(stripTags(n));
    else if (Array.isArray(n)) n.forEach(walk);
    else if (typeof n === 'object') {
      if (n.name) out.push(`${n.name}.`);
      if (n.entries) walk(n.entries);
      if (n.items) walk(n.items);
      if (n.entry) walk(n.entry);
    }
  };
  walk(entries);
  return out.join(' ');
}

const STYLE_TAGS: Record<string, (c: ReactNode, k: number) => ReactNode> = {
  b: (c, k) => <b key={k}>{c}</b>,
  bold: (c, k) => <b key={k}>{c}</b>,
  i: (c, k) => <i key={k}>{c}</i>,
  italic: (c, k) => <i key={k}>{c}</i>,
  u: (c, k) => <u key={k}>{c}</u>,
  s: (c, k) => <s key={k}>{c}</s>,
  note: (c, k) => <i key={k}>{c}</i>,
};

const REF_TAGS = new Set(['spell', 'item', 'feat', 'condition', 'sense', 'skill', 'variantrule', 'action', 'creature', 'optfeature', 'class', 'race', 'background', 'status', 'disease', 'hazard', 'deity', 'language', 'classFeature', 'subclassFeature', 'itemProperty', 'itemMastery', 'book', 'adventure', 'table', 'quickref', 'card', 'deck', 'boon', 'psionic', 'object', 'vehicle', 'trap', 'reward', 'charoption', 'cult', 'recipe', 'facility']);

export function InlineText({ text, view }: { text: string; view?: DataView }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  let k = 0;
  const str = String(text ?? '');
  for (const m of str.matchAll(TAG_RE)) {
    if (m.index! > last) nodes.push(str.slice(last, m.index));
    const tag = m[1];
    const body = m[2];
    const parts = body.split('|');
    if (STYLE_TAGS[tag]) nodes.push(STYLE_TAGS[tag](<InlineText text={body} view={view} />, k++));
    else if (REF_TAGS.has(tag)) {
      const display = stripTags(m[0]);
      const term = { tag, name: stripTags(parts[0]), source: parts[1] || undefined };
      nodes.push(
        termEntity(view, term) ? (
          <span
            key={k++}
            className="ref"
            role="button"
            tabIndex={0}
            aria-haspopup="dialog"
            onClick={(e) => openTerm(term, e.currentTarget)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openTerm(term, e.currentTarget))}
          >
            {display}
          </span>
        ) : (
          <Fragment key={k++}>{display}</Fragment>
        ),
      );
    } else nodes.push(<Fragment key={k++}>{stripTags(m[0])}</Fragment>);
    last = m.index! + m[0].length;
  }
  if (last < str.length) nodes.push(str.slice(last));
  return <>{nodes}</>;
}

function Entry({ e, view, depth }: { e: any; view?: DataView; depth: number }): ReactNode {
  const opt = useContext(OptionTables);
  if (e == null) return null;
  if (typeof e === 'string')
    return (
      <p>
        <InlineText text={e} view={view} />
      </p>
    );
  switch (e.type) {
    case 'list':
      if (opt !== null && e.items?.length && e.items.every((it: any) => it && typeof it === 'object' && it.name))
        return (
          <table className="etable">
            <thead>
              <tr>
                <th>{opt}</th>
                <th>Benefit</th>
              </tr>
            </thead>
            <tbody>
              {e.items.map((it: any, i: number) => (
                <tr key={i}>
                  <td>{stripTags(it.name)}</td>
                  <td>
                    {it.entry && <InlineText text={it.entry} view={view} />}
                    {it.entries && <Entries entries={it.entries} view={view} depth={depth + 1} inline />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      return (
        <ul className={/^list-(hang|no-bullets)/.test(e.style ?? '') ? 'plain' : undefined}>
          {(e.items ?? []).map((it: any, i: number) => (
            <li key={i}>
              {typeof it === 'string' ? (
                <InlineText text={it} view={view} />
              ) : it.type === 'item' || it.type === 'itemSub' ? (
                <>
                  {it.name && <span className="ename">{it.name} </span>}
                  {it.entry && <InlineText text={it.entry} view={view} />}
                  {it.entries && <Entries entries={it.entries} view={view} depth={depth + 1} inline />}
                </>
              ) : (
                <Entry e={it} view={view} depth={depth + 1} />
              )}
            </li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <table className="etable">
          {e.caption && <caption>{stripTags(e.caption)}</caption>}
          {e.colLabels && (
            <thead>
              <tr>
                {e.colLabels.map((c: string, i: number) => (
                  <th key={i}>{stripTags(c)}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {(e.rows ?? []).map((r: any, i: number) => (
              <tr key={i}>
                {(Array.isArray(r) ? r : r.row ?? []).map((c: any, j: number) => (
                  <td key={j}>{typeof c === 'string' || typeof c === 'number' ? <InlineText text={String(c)} view={view} /> : c?.roll ? `${c.roll.exact ?? `${c.roll.min}–${c.roll.max}`}` : <Entry e={c} view={view} depth={depth + 1} />}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'inset':
    case 'insetReadaloud':
    case 'quote':
      return (
        <blockquote>
          {e.name && <div className="ename">{e.name}</div>}
          <Entries entries={e.entries} view={view} depth={depth + 1} />
          {e.by && <div className="xs muted">— {e.by}</div>}
        </blockquote>
      );
    case 'item':
      return (
        <p>
          {e.name && <span className="ename">{e.name} </span>}
          {e.entry && <InlineText text={e.entry} view={view} />}
          {e.entries && <Entries entries={e.entries} view={view} depth={depth + 1} inline />}
        </p>
      );
    case 'abilityDc':
      return (
        <p style={{ textAlign: 'center' }}>
          <b>{e.name} save DC</b> = 8 + your Proficiency Bonus + your {(e.attributes ?? []).join('/').toUpperCase()} modifier
        </p>
      );
    case 'abilityAttackMod':
      return (
        <p style={{ textAlign: 'center' }}>
          <b>{e.name} attack modifier</b> = your Proficiency Bonus + your {(e.attributes ?? []).join('/').toUpperCase()} modifier
        </p>
      );
    case 'refClassFeature':
    case 'refSubclassFeature':
    case 'refOptionalfeature':
    case 'refFeat': {
      const r: string = e.classFeature ?? e.subclassFeature ?? e.optionalfeature ?? e.feat ?? '';
      const ent = refEntity(e, view);
      // Options (invocations, maneuvers…) only from the books chosen in Settings.
      if (e.type === 'refOptionalfeature' && view && (!ent || !view.allowed(ent))) return null;
      const name = r.split('|')[0];
      if (ent?.entries?.length) return <Entry e={{ type: 'entries', name, entries: ent.entries }} view={view} depth={Math.max(depth, 1)} />;
      return (
        <p>
          <span className="ename">{name}</span>
        </p>
      );
    }
    case 'image':
    case 'gallery':
    case 'statblock':
    case 'statblockInline':
    case 'hr':
      return null;
    case 'inline':
    case 'inlineBlock':
      return (
        <p>
          {(e.entries ?? []).map((x: any, i: number) => (typeof x === 'string' ? <InlineText key={i} text={x} view={view} /> : <Fragment key={i}>{flattenText(x)}</Fragment>))}
        </p>
      );
    default: {
      // entries / section / options / variantSub / etc.
      const kids: any[] = e.entries ?? [];
      if (opt !== null && e.name && opt !== optionLabel(e.name))
        return (
          <OptionTables.Provider value={optionLabel(e.name)}>
            <Entry e={e} view={view} depth={depth} />
          </OptionTables.Provider>
        );
      if (e.name && kids.length && typeof kids[0] === 'string' && depth > 0) {
        return (
          <>
            <p>
              <span className="ename">{e.name}. </span>
              <InlineText text={kids[0]} view={view} />
            </p>
            <Entries entries={kids.slice(1)} view={view} depth={depth + 1} />
          </>
        );
      }
      return (
        <>
          {e.name && <h5>{e.name}</h5>}
          <Entries entries={kids} view={view} depth={depth + 1} />
        </>
      );
    }
  }
}

export function Entries({ entries, view, depth = 1, inline, optionTables }: { entries: any; view?: DataView; depth?: number; inline?: boolean; optionTables?: boolean }) {
  const opt = useContext(OptionTables);
  if (!entries) return null;
  if (optionTables && opt === null)
    return (
      <OptionTables.Provider value={optionLabel()}>
        <Entries entries={entries} view={view} depth={depth} inline={inline} />
      </OptionTables.Provider>
    );
  const list = Array.isArray(entries) ? entries : [entries];
  if (inline) {
    return (
      <>
        {list.map((e, i) => (typeof e === 'string' ? <InlineText key={i} text={e} view={view} /> : <Entry key={i} e={e} view={view} depth={depth} />))}
      </>
    );
  }
  return (
    <>
      {list.map((e, i) => (
        <Entry key={i} e={e} view={view} depth={depth} />
      ))}
    </>
  );
}

/** Book lore ("fluff") as an italic block. */
export function Lore({ fluff, view, max = 2 }: { fluff?: Any; view?: DataView; max?: number }) {
  if (!fluff?.entries) return null;
  const paras: any[] = [];
  const walk = (n: any) => {
    if (typeof n === 'string') paras.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n?.entries && !n.name) walk(n.entries);
  };
  walk(fluff.entries);
  if (!paras.length) return null;
  return (
    <details className="lore">
      <summary style={{ listStyle: 'none', cursor: 'pointer' }}>
        {paras.slice(0, max).map((p, i) => (
          <p key={i}>
            <InlineText text={p} view={view} />
          </p>
        ))}
        {(paras.length > max || fluff.entries.some((x: any) => x?.name)) && <MoreLabel more="Read more" less="Read less" />}
      </summary>
      <div className="entries">
        {paras.slice(max).map((p, i) => (
          <p key={i}>
            <InlineText text={p} view={view} />
          </p>
        ))}
        <Entries entries={collectNamed(fluff.entries)} view={view} />
      </div>
    </details>
  );
}

function collectNamed(entries: any[]): any[] {
  const out: any[] = [];
  const walk = (n: any) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      if (n.name) out.push(n);
      else if (n.entries) walk(n.entries);
    }
  };
  walk(entries);
  return out;
}
