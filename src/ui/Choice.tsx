import { Fragment, useEffect, useMemo, useState } from 'react';
import { type Any, titleCase } from '../data/util';
import type { ChoiceSpec, Option } from '../rules/types';
import { useApp } from './context';
import { Entries } from './Entries';

const BIG_KINDS = new Set(['spell', 'feat', 'optfeature', 'item']);
const isPhone = () => window.matchMedia('(max-width: 820px)').matches;

/**
 * One choice. `embedded`: it sits under its feature's text (Classes & Levels), so it gets a small "Choose…" heading,
 * and once complete it shows the picks with their book text and a Change link.
 */
export function Choice({ spec, embedded }: { spec: ChoiceSpec; embedded?: boolean }) {
  const { char, setChoice } = useApp();
  const value = char.choices[spec.id] ?? [];
  const validCount = value.filter((v) => spec.options.some((o) => o.value === v)).length;
  const invalid = value.filter((v) => v && !spec.options.some((o) => o.value === v));
  const over = spec.weights ? 0 : Math.max(0, validCount - spec.count); // e.g. after lowering your level
  const done = !over && validCount >= Math.min(spec.count, spec.options.length);
  // Finished choices fold into one line; "change" (or a to-do jump) opens them again.
  const [expanded, setExpanded] = useState(!done);
  useEffect(() => {
    const onFocus = (e: Event) => (e as CustomEvent<string>).detail === spec.id && setExpanded(true);
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, [spec.id]);
  const chosenLabels = spec.options.filter((o) => value.includes(o.value)).map((o) => o.label);

  if (embedded && done && !expanded && !invalid.length) return <ChosenSummary spec={spec} value={value} onChange={() => setExpanded(true)} />;
  if (done && !expanded && !invalid.length) {
    return (
      <div className="choice collapsed" data-choice={spec.id}>
        <div className="q">
          <span>
            ✓ {spec.label}: <span className="val">{spec.weights ? value.map((v, i) => `${v.toUpperCase()} +${spec.weights![i]}`).join(', ') : chosenLabels.join(', ')}</span>
          </span>
          <span className="cnt">
            <button className="link" onClick={() => setExpanded(true)}>
              change
            </button>
          </span>
        </div>
      </div>
    );
  }

  // Under a feature, the picker folds into the picks as soon as the last one is made.
  const fold = (picked: number) => embedded && picked >= Math.min(spec.count, spec.options.length) && setExpanded(false);
  const toggle = (v: string) => {
    if (spec.count === 1) {
      setChoice(spec.id, value[0] === v ? [] : [v]);
      if (value[0] !== v) fold(1);
      return;
    }
    if (value.includes(v)) setChoice(spec.id, value.filter((x) => x !== v));
    else if (validCount < spec.count) {
      setChoice(spec.id, [...value.filter((x) => spec.options.some((o) => o.value === x)), v]);
      fold(validCount + 1);
    }
  };

  return (
    <div className={`choice ${done ? '' : 'need'} ${embedded ? 'embedded' : ''}`} data-choice={spec.id}>
      <div className={embedded ? 'subq' : 'q'}>
        {spec.label}
        <span className={`cnt ${done ? 'done' : ''}`}>
          {done ? '✓ ' : ''}
          {validCount} / {spec.count}
          {done && (
            <>
              {' · '}
              <button className="link" onClick={() => setExpanded(false)}>
                done
              </button>
            </>
          )}
        </span>
      </div>
      {invalid.length > 0 && (
        <div className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          No longer available with your current settings: {invalid.map((v) => v.split('|')[0]).join(', ')}{' '}
          <button className="link" onClick={() => setChoice(spec.id, value.filter((v) => !invalid.includes(v)))}>
            Remove
          </button>
        </div>
      )}
      {over > 0 && (
        <div className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          You can only have {spec.count}: remove {over}.
        </div>
      )}
      {spec.weights ? (
        <WeightedAbility spec={spec} value={value} />
      ) : BIG_KINDS.has(spec.kind ?? '') || spec.options.length > 30 ? (
        <BigList spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      ) : (
        <ChipChoice spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      )}
    </div>
  );
}

/** A finished embedded choice: each pick with its book text (when it has any), and a Change link. */
function ChosenSummary({ spec, value, onChange }: { spec: ChoiceSpec; value: string[]; onChange: () => void }) {
  const { view } = useApp();
  const infoOf = useOptionInfo(spec);
  const picks = spec.options.filter((o) => value.includes(o.value));
  const plain = isSkillSpec(spec) || picks.every((o) => !infoOf(o)?.entries);
  const change = (
    <button className="link" onClick={onChange}>
      Change
    </button>
  );
  return (
    <div className="choice embedded" data-choice={spec.id}>
      <div className="subq">{picks.length > 1 ? 'Your choices' : 'Your choice'}</div>
      {plain ? (
        <div className="chosen-card">
          <div className="top">
            <b>{picks.map((o) => o.label).join(', ')}</b>
            <span className="spacer" />
            {change}
          </div>
        </div>
      ) : (
        picks.map((o, i) => {
          const info = infoOf(o);
          return (
            <div key={o.value} className="chosen-card">
              <div className="top">
                <b>{info?.name ?? o.label}</b>
                {info?.meta ? <span className="meta">{info.meta}</span> : o.entity?.source && <span className="meta">{o.entity.source}</span>}
                <span className="spacer" />
                {i === 0 && change}
              </div>
              {info?.entries && (
                <div className="entries">
                  <Entries entries={info.entries} view={view} />
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

const isSkillSpec = (spec: ChoiceSpec) => ['skill', 'expertise'].includes(spec.profCat ?? spec.kind ?? '');

/** Book text for an option: its own entity, or a skill / language / tool looked up by name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function useOptionInfo(spec: ChoiceSpec): (o: Option) => { name: string; meta?: string; entries?: any; e?: any } | undefined {
  const { view, char } = useApp();
  const pref = char.settings.edition === '2024' ? 'XPHB' : 'PHB';
  return (o: Option) => {
    const e = o.entity;
    if (e?.weaponCategory) {
      // Weapons: stats line + the mastery property's book text
      const PROP: Record<string, string> = { F: 'Finesse', L: 'Light', H: 'Heavy', '2H': 'Two-Handed', R: 'Reach', V: 'Versatile', T: 'Thrown', A: 'Ammunition', LD: 'Loading', AF: 'Ammunition', RLD: 'Reload', S: 'Special' };
      const DMG: Record<string, string> = { S: 'Slashing', P: 'Piercing', B: 'Bludgeoning' };
      const props = (e.property ?? []).map((x: Any) => {
        const k = String(typeof x === 'string' ? x : x?.uid ?? '').split('|')[0];
        const n = PROP[k] ?? k;
        return n === 'Versatile' && e.dmg2 ? `Versatile (${e.dmg2})` : (n === 'Thrown' || n === 'Ammunition') && e.range ? `${n} (${e.range})` : n;
      });
      const meta = [`${titleCase(e.weaponCategory)} ${String(e.type ?? '').startsWith('R') ? 'Ranged' : 'Melee'} Weapon`, e.dmg1 && `${e.dmg1} ${DMG[e.dmgType] ?? e.dmgType ?? ''}`.trim(), props.join(', '), e.weight && `${e.weight} lb.`].filter(Boolean).join(' · ');
      const mastery = (e.mastery ?? []).map((m: Any) => String(typeof m === 'string' ? m : m?.uid ?? '').split('|')[0]);
      const props2 = mastery.map((m: string) => {
        const hits = (view.data.itemMasteries ?? []).filter((x: Any) => x.name === m);
        const mm = hits.find((x: Any) => x.source === pref) ?? hits[0];
        return { type: 'entries', name: `Mastery: ${m}`, entries: mm?.entries ?? [] };
      });
      return { name: e.name ?? o.label, meta, entries: [...props2, ...(e.entries ?? [])] };
    }
    if (e?.entries) return { name: spec.kind === 'item' && e.name ? e.name : o.label, entries: e.entries, e };
    const name = o.label.replace(/\s*\(.*\)$/, '').toLowerCase();
    const byName = (list: Any[]) => {
      const hits = list.filter((x) => String(x.name).toLowerCase() === name);
      return hits.find((x) => x.source === pref) ?? hits[0];
    };
    const cat = spec.profCat ?? spec.kind;
    if (cat === 'skill' || cat === 'expertise' || cat === 'mixed') {
      const sk = byName(view.data.skills ?? []);
      if (sk) return { name: sk.name, meta: `Skill · ${String(sk.ability).toUpperCase()}`, entries: sk.entries };
    }
    if (cat === 'language' || cat === 'mixed') {
      const l = byName(view.languages);
      if (l) return { name: l.name, meta: [l.type && `${titleCase(l.type)} language`, l.typicalSpeakers?.length && `Typical speakers: ${l.typicalSpeakers.join(', ')}`, l.script && `Script: ${l.script}`].filter(Boolean).join(' · '), entries: l.entries };
    }
    if (cat === 'tool' || cat === 'mixed') {
      const t = byName(view.data.items ?? []);
      if (t?.entries) return { name: t.name, meta: 'Tool', entries: t.entries };
    }
    return undefined;
  };
}

function OptionInfo({ info, chosen }: { info: ReturnType<ReturnType<typeof useOptionInfo>>; chosen: boolean }) {
  const { view } = useApp();
  if (!info) return null;
  return (
    <>
      <h4>
        {info.name}
        {chosen && <span className="pk">✓ chosen</span>}
      </h4>
      {info.e ? <OptionMeta e={info.e} /> : info.meta && <p className="xs muted">{info.meta}</p>}
      <Entries entries={info.entries} view={view} />
      {info.e?.entriesHigherLevel && <Entries entries={info.e.entriesHigherLevel} view={view} />}
    </>
  );
}

/** Short choices: chips pick; clicking (or tabbing to) a chip shows its book text in a card below (skills show their ability instead). */
function ChipChoice({ spec, value, toggle, full }: { spec: ChoiceSpec; value: string[]; toggle: (v: string) => void; full: boolean }) {
  const { view } = useApp();
  const infoOf = useOptionInfo(spec);
  // Skills need no description: the chip shows the skill's ability instead (Intimidation CHA).
  const skills = isSkillSpec(spec);
  const abilityOf = (o: Option) => {
    const n = o.label.replace(/\s*\(.*\)$/, '').toLowerCase();
    const sk = (view.data.skills ?? []).find((x: Any) => String(x.name).toLowerCase() === n);
    return sk?.ability ? String(sk.ability).toUpperCase() : undefined;
  };
  const hasInfo = useMemo(() => !skills && spec.options.some((o) => infoOf(o)), [spec.options]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focus, setFocus] = useState<string | undefined>();
  const shown = spec.options.find((o) => o.value === (focus ?? value[value.length - 1]));
  const info = shown && infoOf(shown);
  return (
    <>
      <div className="chips">
        {spec.options.map((o) => {
          const on = value.includes(o.value);
          const off = !on && (o.disabled || (spec.count > 1 && full));
          return (
            <button
              key={o.value}
              className={`chip ${on ? 'on' : ''} ${off ? 'off' : ''} ${hasInfo && shown?.value === o.value ? 'focus' : ''}`}
              aria-disabled={off || undefined}
              aria-pressed={on}
              onFocus={() => hasInfo && setFocus(o.value)}
              onClick={() => {
                setFocus(o.value);
                if (!off) toggle(o.value);
              }}
              title={o.detail}
            >
              {skills && on && <span aria-hidden>✓</span>}
              {o.label}
              {skills && abilityOf(o) ? <span className="ab">{abilityOf(o)}</span> : o.detail && <small>{o.detail}</small>}
            </button>
          );
        })}
      </div>
      {hasInfo && info && (
        <div className="opt-info entries">
          <OptionInfo info={info} chosen={value.includes(shown!.value)} />
        </div>
      )}
    </>
  );
}

function WeightedAbility({ spec, value }: { spec: ChoiceSpec; value: string[] }) {
  const { setChoice } = useApp();
  const weights = spec.weights!;
  const set = (i: number, v: string) => {
    const next = weights.map((_, j) => value[j] ?? '');
    next[i] = v;
    // keep picks distinct
    next.forEach((x, j) => {
      if (j !== i && x === v) next[j] = '';
    });
    // stored values must be a dense prefix for analysis; keep order, empty strings are ignored as invalid
    setChoice(spec.id, next);
  };
  return (
    <div className="weights">
      {weights.map((w, i) => (
        <label key={i}>
          <b>+{w}</b>
          <select className="input" value={value[i] ?? ''} onChange={(e) => set(i, e.target.value)}>
            <option value="">— choose —</option>
            {spec.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

function BigList({ spec, value, toggle, full }: { spec: ChoiceSpec; value: string[]; toggle: (v: string) => void; full: boolean }) {
  const infoOf = useOptionInfo(spec);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState<Option | undefined>();
  const [onlySel, setOnlySel] = useState(false);
  const [level, setLevel] = useState<string>('');
  const levels = useMemo(() => [...new Set(spec.options.map((o) => o.detail).filter(Boolean))] as string[], [spec.options]);
  const list = spec.options.filter(
    (o) => (!q || o.label.toLowerCase().includes(q.toLowerCase())) && (!onlySel || value.includes(o.value)) && (!level || o.detail === level),
  );
  // Nothing clicked yet: show the last chosen option, else the first one.
  const shown = focus ?? spec.options.find((o) => value.includes(o.value)) ?? list[0];
  const selectedLabels = spec.options.filter((o) => value.includes(o.value)).map((o) => o.label);
  return (
    <>
      <div className="biglist">
        <div className="lst">
          <div className="tools">
            <input className="input" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
            {spec.kind === 'spell' && levels.length > 1 && levels.length < 12 && (
              <select className="input" style={{ flex: '0 0 auto', width: 'auto' }} value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">All levels</option>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            )}
            <label className="xs muted row" style={{ gap: 4 }}>
              <input type="checkbox" checked={onlySel} onChange={(e) => setOnlySel(e.target.checked)} /> chosen
            </label>
          </div>
          <ul>
            {list.map((o) => {
              const on = value.includes(o.value);
              const warn = o.detail?.startsWith('Requires');
              return (
                <Fragment key={o.value}>
                  <li
                    className={`${on ? 'sel' : ''} ${shown?.value === o.value ? 'focus' : ''} ${warn ? 'warnopt' : ''}`}
                    onClick={() => setFocus(focus?.value === o.value && isPhone() ? undefined : o)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFocus(o))}
                    tabIndex={0}
                    title="Show its description"
                  >
                    <input
                      type={spec.count === 1 ? 'radio' : 'checkbox'}
                      checked={on}
                      disabled={!on && (o.disabled || (full && spec.count > 1))}
                      onChange={() => toggle(o.value)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Choose ${o.label}`}
                    />
                    <span className="nm">{o.label}</span>
                    {o.detail && <span className="d">{o.detail}</span>}
                  </li>
                  {focus?.value === o.value && (
                    <li className="inline-desc entries" aria-live="polite">
                      <OptionInfo info={infoOf(o)} chosen={on} />
                    </li>
                  )}
                </Fragment>
              );
            })}
            {!list.length && <li className="muted">No matches</li>}
          </ul>
        </div>
        <div className="desc entries">
          {shown && <OptionInfo info={infoOf(shown) ?? { name: shown.label }} chosen={value.includes(shown.value)} />}
        </div>
      </div>
      {selectedLabels.length > 0 && <div className="selected-line muted">Chosen: {selectedLabels.join(', ')}</div>}
    </>
  );
}

const SCHOOL: Record<string, string> = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function OptionMeta({ e }: { e: any }) {
  if (e.level !== undefined && e.school) {
    const time = (e.time ?? []).map((t: { number: number; unit: string }) => `${t.number} ${t.unit}`).join(', ');
    const range = e.range?.distance ? `${e.range.distance.amount ?? ''} ${e.range.distance.type}`.trim() : e.range?.type;
    const comps = e.components ? Object.keys(e.components).map((k) => k.toUpperCase()).join(', ') : '';
    const dur = (e.duration ?? []).map((d: { type: string; duration?: { amount: number; type: string }; concentration?: boolean }) => (d.duration ? `${d.concentration ? 'Concentration, ' : ''}${d.duration.amount} ${d.duration.type}` : d.type)).join(', ');
    return (
      <p className="xs muted">
        {e.level === 0 ? `${SCHOOL[e.school] ?? e.school} cantrip` : `Level ${e.level} ${SCHOOL[e.school] ?? e.school}`} · {time} · {range} · {comps} · {dur} · {e.source}
      </p>
    );
  }
  if (e.prerequisite) return <p className="xs muted">Source: {e.source}</p>;
  return <p className="xs muted">Source: {e.source}</p>;
}

export function ChoiceList({ specs, emptyText }: { specs: ChoiceSpec[]; emptyText?: string }) {
  if (!specs.length) return emptyText ? <p className="muted small">{emptyText}</p> : null;
  const sections: { name: string; specs: ChoiceSpec[] }[] = [];
  for (const s of specs) {
    const sec = sections.find((x) => x.name === s.section);
    if (sec) sec.specs.push(s);
    else sections.push({ name: s.section, specs: [s] });
  }
  return (
    <div className="choices-block">
      {sections.map((sec) => (
        <div key={sec.name} className="choice-section">
          {sections.length > 1 && <h3>{sec.name}</h3>}
          {sec.specs.map((s) => (
            <Choice key={s.id} spec={s} />
          ))}
        </div>
      ))}
    </div>
  );
}
