import { Fragment, type ReactNode, useMemo, useState } from 'react';
import { beastLine } from '../data/beasts';
import { masteryEntries, weaponLine } from '../data/itemText';
import { stripTags } from '../data/tags';
import { ABILITY_NAMES, type Ability, type Any, titleCase } from '../data/util';
import { type ChoiceSpec, type Option, picksNeeded } from '../rules/types';
import { assignAbility, increaseState, isIncrease, shownSpecs } from './choiceProgress';
import { useApp } from './context';
import { Entries } from './Entries';
import { MoreLabel } from './MoreLabel';
import { useOpen } from './useOpen';

const BIG_KINDS = new Set(['spell', 'feat', 'optfeature', 'item', 'beast']);
const isPhone = () => window.matchMedia('(max-width: 820px)').matches;

/** "2 to choose", or "✓ Close" once finished, at the end of an open choice's heading line. */
export function ChoiceCount({ done, left, optional, onClose }: { done: boolean; left: number; optional?: boolean; onClose: () => void }) {
  return (
    <span className={`cnt ${done ? 'done' : optional ? 'opt' : ''}`}>
      {done ? '✓' : optional ? 'Optional' : `${Math.max(1, left)} to choose`}
      {done && (
        <>
          {' '}
          <button className="link" onClick={onClose}>
            Close
          </button>
        </>
      )}
    </span>
  );
}

/** A finished choice you closed, in one line. */
export function ClosedChoice({ spec, text, onChange }: { spec: Pick<ChoiceSpec, 'id' | 'label'>; text: string; onChange: () => void }) {
  return (
    <div className="choice collapsed" data-choice={spec.id}>
      <div className="q">
        <span>
          {spec.label}: <span className="val">{text}</span>
        </span>
        <span className="cnt">
          <button className="link" onClick={onChange}>
            Change
          </button>
        </span>
      </div>
    </div>
  );
}

export function Choice(props: { spec: ChoiceSpec; embedded?: boolean }) {
  return isIncrease(props.spec) ? <AbilityChoice {...props} /> : <ListChoice {...props} />;
}

/**
 * One choice. `embedded`: it sits under its feature's text (Classes & Levels), so it gets a small "Choose…" heading,
 * and once complete and closed it shows the picks with their book text and a Change link.
 */
function ListChoice({ spec, embedded }: { spec: ChoiceSpec; embedded?: boolean }) {
  const { char, setChoice } = useApp();
  const value = char.choices[spec.id] ?? [];
  const validCount = value.filter((v) => spec.options.some((o) => o.value === v)).length;
  const invalid = value.filter((v) => v && !spec.options.some((o) => o.value === v));
  const over = Math.max(0, validCount - spec.count); // e.g. after lowering your level
  const wrong = spec.options.some((o) => o.problem && value.includes(o.value));
  const done = !over && !wrong && validCount >= picksNeeded(spec);
  const [open, setOpen] = useOpen(done, [spec.id]);
  const big = BIG_KINDS.has(spec.kind ?? '') || spec.options.length > 30;
  const chosenLabels = spec.options.filter((o) => value.includes(o.value)).map((o) => o.label);

  if (embedded && !open && !invalid.length) return <ChosenSummary spec={spec} value={value} onChange={() => setOpen(true)} />;
  if (!open && !invalid.length) return <ClosedChoice spec={spec} text={chosenLabels.join(', ')} onChange={() => setOpen(true)} />;

  const toggle = (v: string) => {
    if (spec.count === 1) {
      setChoice(spec.id, value[0] === v ? [] : [v]);
      return;
    }
    if (value.includes(v)) setChoice(spec.id, value.filter((x) => x !== v));
    else if (validCount < spec.count) setChoice(spec.id, [...value.filter((x) => spec.options.some((o) => o.value === x)), v]);
  };

  return (
    <div className={`choice ${done ? '' : 'need'} ${embedded ? 'embedded' : ''}`} data-choice={spec.id}>
      <div className={embedded ? 'subq' : 'q'}>
        {spec.label}
        <ChoiceCount done={done} left={picksNeeded(spec) - validCount} optional={spec.optional} onClose={() => setOpen(false)} />
      </div>
      <ChoiceProblems spec={spec} value={value} />
      {big ? (
        <BigList spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      ) : (
        <ChipChoice spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      )}
    </div>
  );
}

/** Picks that no longer fit: not offered any more, or more than you can have. */
export function ChoiceProblems({ spec, value }: { spec: ChoiceSpec; value: string[] }) {
  const { setChoice } = useApp();
  const invalid = value.filter((v) => v && !spec.options.some((o) => o.value === v));
  const over = spec.weights ? 0 : Math.max(0, value.length - invalid.length - spec.count);
  const wrong = spec.options.filter((o) => o.problem && value.includes(o.value));
  return (
    <>
      {wrong.map((o) => (
        <div key={o.value} className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          {o.problem}{' '}
          <button className="link" onClick={() => setChoice(spec.id, value.filter((v) => v !== o.value))}>
            Remove
          </button>
        </div>
      ))}
      {invalid.length > 0 && (
        <div className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          Not available any more at your level or with your settings: {invalid.map((v) => v.split('|')[0]).join(', ')}{' '}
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
    </>
  );
}

/** A closed embedded choice, set like the book: each pick's name runs into its text; Change sits beside them. */
function ChosenSummary({ spec, value, onChange }: { spec: ChoiceSpec; value: string[]; onChange: () => void }) {
  const { view } = useApp();
  const infoOf = useOptionInfo(spec);
  const picks = spec.options.filter((o) => value.includes(o.value));
  const plain = isSkillSpec(spec) || picks.every((o) => !infoOf(o)?.entries);
  if (plain) return <ChosenText id={spec.id} text={picks.map((o) => o.label).join(', ')} onChange={onChange} />;
  return (
    <ChosenFrame id={spec.id} onChange={onChange}>
      {picks.map((o) => {
        const info = infoOf(o);
        return (
          <div key={o.value} className="chosen-pick entries">
            <span className="ename run-in">{info?.name ?? o.label}. </span>
            {spec.kind === 'beast' ? <StatBlock beast={o.entity!} /> : info?.entries && <Entries entries={info.entries} view={view} />}
            {info?.meta && <div className="meta">{info.meta}</div>}
          </div>
        );
      })}
    </ChosenFrame>
  );
}

/** A chosen beast: its numbers on one line, its stat block folded away. */
function StatBlock({ beast }: { beast: Any }) {
  const { view } = useApp();
  return (
    <>
      <p>{beastLine(beast)}</p>
      <details className="more">
        <summary>
          <MoreLabel more="Stat block" less="Less" />
        </summary>
        <Entries entries={beast.entries} view={view} />
      </details>
    </>
  );
}

function ChosenFrame({ id, onChange, children }: { id: string; onChange: () => void; children: ReactNode }) {
  return (
    <div className="choice embedded chosen" data-choice={id}>
      <div className="picks">{children}</div>
      <button className="link" onClick={onChange}>
        Change
      </button>
    </div>
  );
}

function ChosenText({ text, ...frame }: { id: string; text: string; onChange: () => void }) {
  return (
    <ChosenFrame {...frame}>
      <div className="chosen-pick entries">
        <span className="ename run-in">{text}</span>
      </div>
    </ChosenFrame>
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
      return { name: e.name ?? o.label, meta: weaponLine(e), entries: [...masteryEntries(e, view.data.itemMasteries ?? [], pref), ...(e.entries ?? [])] };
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
      if (l) return { name: l.name, meta: [l.type && `${titleCase(l.type)} language`, l.typicalSpeakers?.length && `Typical speakers: ${stripTags(l.typicalSpeakers.join(', '))}`, l.script && `Script: ${l.script}`].filter(Boolean).join(' · '), entries: l.entries };
    }
    if (cat === 'tool' || cat === 'mixed') {
      const t = byName(view.data.items ?? []);
      if (t?.entries) return { name: t.name, meta: 'Tool', entries: t.entries };
    }
    return undefined;
  };
}

/** `under`: the row it opens beneath, whose name and book needn't be said again. */
function OptionInfo({ info, chosen, under }: { info: ReturnType<ReturnType<typeof useOptionInfo>>; chosen: boolean; under?: Option }) {
  const { view } = useApp();
  if (!info) return null;
  return (
    <>
      {info.name !== under?.label && (
        <h4>
          {info.name}
          {chosen && !under && <span className="pk">✓ chosen</span>}
        </h4>
      )}
      {info.e ? (!under || info.e.level !== undefined || under.detail !== info.e.source) && <OptionMeta e={info.e} /> : info.meta && <p className="xs muted">{info.meta}</p>}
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
  const listed = spec.options.filter((o) => !o.hidden);
  if (!listed.length) return <p className="small muted" style={{ margin: 0 }}>You have no skill proficiencies yet. Choose those first.</p>;
  return (
    <>
      <div className={`chips ${spec.count === 1 ? 'one' : ''}`}>
        {listed.map((o) => {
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
              {o.label}
              {skills && abilityOf(o) ? <span className="ab">{abilityOf(o)}</span> : o.detail && <small>{o.detail}</small>}
              {skills && spec.upgrade && o.detail && <small>{o.detail}</small>}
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

/**
 * An ability score increase as one choice: radio buttons for how to increase (+2 to one / +1 to two),
 * then an underlined list per amount to pick its ability from.
 */
function AbilityChoice({ spec, embedded }: { spec: ChoiceSpec; embedded?: boolean }) {
  const { char, setChoice } = useApp();
  const { modes, chosen, mode, inc, picks, have, need, done } = increaseState(spec, char.choices);
  const [open, setOpen] = useOpen(done, inc ? [spec.id, inc.id] : [spec.id]);
  const nameOf = (a: string) => ABILITY_NAMES[a as Ability] ?? a;

  if (!open) {
    const text = inc ? picks.map((a, i) => `${nameOf(a)} +${inc.weights[i]}`).join(', ') : (chosen?.label ?? '');
    return embedded ? <ChosenText id={spec.id} text={text} onChange={() => setOpen(true)} /> : <ClosedChoice spec={spec} text={text} onChange={() => setOpen(true)} />;
  }

  const setMode = (o: Option) => {
    setChoice(spec.id, [o.value]);
    // Keep the abilities already picked, as far as they fit the new amounts.
    const to = o.increase;
    if (to && !to.all) setChoice(to.id, (char.choices[to.id] ?? []).filter((a) => to.from.includes(a)).slice(0, to.weights.length));
  };
  const setPicks = (next: string[]) => {
    if (!inc) return;
    if (modes && !chosen && mode) setChoice(spec.id, [mode.value]);
    setChoice(inc.id, next);
  };

  return (
    <div className={`choice ability-choice ${done ? '' : 'need'} ${embedded ? 'embedded' : ''}`} data-choice={spec.id}>
      <div className={embedded ? 'subq' : 'q'}>
        {spec.label}
        <ChoiceCount done={done} left={need - have} onClose={() => setOpen(false)} />
      </div>
      {modes && (
        <div className="modes" role="radiogroup" aria-label={spec.label}>
          {modes.map((o) => (
            <label key={o.value}>
              <input type="radio" name={spec.id} checked={o === mode} onChange={() => setMode(o)} />
              {o.label}
            </label>
          ))}
        </div>
      )}
      {!modes && <ChoiceProblems spec={spec} value={char.choices[spec.id] ?? []} />}
      {inc && (
        <div className="amounts" data-choice={inc.id === spec.id ? undefined : inc.id}>
          {inc.weights.map((w, i) => (
            <label key={i} className={`${picks[i] ? '' : 'none'} ${inc.all ? 'fixed' : ''}`}>
              <b>+{w}</b>
              {inc.all ? (
                <span>{nameOf(picks[i])}</span>
              ) : (
                <select value={picks[i]} onChange={(e) => setPicks(assignAbility(picks, i, e.target.value))}>
                  <option value="">Choose</option>
                  {inc.from.map((a) => {
                    const o = modes ? undefined : spec.options.find((x) => x.value === a);
                    return (
                      <option key={a} value={a} disabled={o?.disabled && picks[i] !== a}>
                        {nameOf(a)}
                        {o?.disabled && o.detail ? ` (${o.detail})` : ''}
                      </option>
                    );
                  })}
                </select>
              )}
            </label>
          ))}
        </div>
      )}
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
            {(spec.kind === 'spell' || spec.kind === 'beast') && levels.length > 1 && levels.length < 12 && (
              <select className="input" style={{ flex: '0 0 auto', width: 'auto' }} value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">{spec.kind === 'beast' ? 'Any CR' : 'All levels'}</option>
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
                      <OptionInfo info={infoOf(o)} chosen={on} under={o} />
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
export function OptionMeta({ e }: { e: any }) {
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
  // A paragraph of the feature itself has no book of its own.
  if (!e.source) return null;
  return <p className="xs muted">Source: {e.source}</p>;
}

export function ChoiceList({ specs, emptyText }: { specs: ChoiceSpec[]; emptyText?: string }) {
  if (!specs.length) return emptyText ? <p className="muted small">{emptyText}</p> : null;
  const sections: { name: string; specs: ChoiceSpec[] }[] = [];
  for (const s of shownSpecs(specs)) {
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
