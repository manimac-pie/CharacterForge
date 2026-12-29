import { Fragment, type KeyboardEvent, type ReactNode, useMemo, useState } from 'react';
import { beastLine } from '../data/beasts';
import { featEntries } from '../data/featText';
import { masteryEntries, weaponLine } from '../data/itemText';
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import { ABILITY_NAMES, type Ability, type Any, titleCase } from '../data/util';
import { type ChoiceSpec, type Option, picksNeeded } from '../rules/types';
import { baseType, preferredSource } from '../rules/universe';
import { assignAbility, increaseState, isIncrease, isLongList, isTabbed, shownSpecs } from './choiceProgress';
import { useApp } from './context';
import { Entries } from './Entries';
import { MoreLabel } from './MoreLabel';
import { useOpen } from './useOpen';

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
  const [open, setOpen, picked] = useOpen(done && !invalid.length && validCount > 0, [spec.id]);
  const big = isLongList(spec);
  const tabbed = isTabbed(spec);
  const chosenLabels = spec.options.filter((o) => value.includes(o.value)).map((o) => o.label);

  if (embedded && !open) return <ChosenSummary spec={spec} value={value} onChange={() => setOpen(true)} />;
  if (!open) return <ClosedChoice spec={spec} text={chosenLabels.join(', ')} onChange={() => setOpen(true)} />;

  const toggle = (v: string) => {
    picked();
    if (spec.count === 1) {
      setChoice(spec.id, value[0] === v ? [] : [v]);
      return;
    }
    if (value.includes(v)) setChoice(spec.id, value.filter((x) => x !== v));
    else if (validCount < spec.count) setChoice(spec.id, [...value.filter((x) => spec.options.some((o) => o.value === x)), v]);
  };

  return (
    <div className={`choice ${done ? '' : 'need'} ${embedded ? 'embedded' : ''} ${tabbed ? 'tabbed' : ''}`} data-choice={spec.id}>
      <div className={embedded ? 'subq' : 'q'}>
        {spec.label}
        {tabbed && <span className="mine">{chosenLabels.join(', ')}</span>}
        {(validCount > 0 || !done) && <ChoiceCount done={done} left={picksNeeded(spec) - validCount} optional={spec.optional} onClose={() => setOpen(false)} />}
      </div>
      <ChoiceProblems spec={spec} value={value} onFix={picked} />
      {tabbed ? (
        <TabbedChoice spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      ) : big ? (
        <BigList spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      ) : (
        <ChipChoice spec={spec} value={value} toggle={toggle} full={validCount >= spec.count} />
      )}
    </div>
  );
}

/** Picks that no longer fit: not offered any more, or more than you can have. */
export function ChoiceProblems({ spec, value, onFix }: { spec: ChoiceSpec; value: string[]; onFix?: () => void }) {
  const { setChoice } = useApp();
  const keep = (fits: (v: string) => boolean) => {
    setChoice(spec.id, value.filter(fits));
    onFix?.();
  };
  const invalid = value.filter((v) => v && !spec.options.some((o) => o.value === v));
  const over = spec.weights ? 0 : Math.max(0, value.length - invalid.length - spec.count);
  const wrong = spec.options.filter((o) => o.problem && value.includes(o.value));
  return (
    <>
      {wrong.map((o) => (
        <div key={o.value} className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          {o.problem}{' '}
          <button className="link" onClick={() => keep((v) => v !== o.value)}>
            Remove
          </button>
        </div>
      ))}
      {invalid.length > 0 && (
        <div className="warnbox" style={{ marginTop: 0, marginBottom: 8 }}>
          Not available any more at your level or with your settings: {invalid.map((v) => v.split('|')[0]).join(', ')}{' '}
          <button className="link" onClick={() => keep((v) => !invalid.includes(v))}>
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

const TOOL_KINDS: Record<string, string> = { AT: "Artisan's Tools", T: 'Other Tools', GS: 'Gaming Sets', INS: 'Instruments' };

/** A tool by name, as the edition's own book has it. */
function findTool(view: DataView, name: string): Any | undefined {
  const hits = view.data.items.filter((i) => TOOL_KINDS[baseType(i.type)] && i.name.toLowerCase() === name);
  const pref = preferredSource(view);
  return hits.find((i) => i.source === pref) ?? hits.find(view.allowed) ?? hits[0];
}

/** The 2024 books list a tool's ability first in its text ("Ability: Dexterity"); the rest is what it does. */
function toolText(view: DataView, tool: Any): { ability?: string; entries?: Any[] } {
  const [list, ...more] = tool.entries ?? [];
  const ability = list?.items?.find?.((i: Any) => i?.name === 'Ability:')?.entries?.[0];
  if (typeof ability === 'string') return { ability, entries: [{ ...list, items: list.items.filter((i: Any) => i.name !== 'Ability:') }, ...more] };
  if (tool.entries) return { entries: tool.entries };
  // Most 2014 tools have no text of their own, only their kind does.
  const kind = view.data.itemTypes.find((t) => t.abbreviation === baseType(tool.type) && t.source === (tool.type.split('|')[1] ?? 'PHB'));
  return { entries: kind?.entries?.flatMap((e: Any) => e.entries ?? e) };
}

const isSkillSpec = (spec: ChoiceSpec) => ['skill', 'expertise'].includes(spec.profCat ?? spec.kind ?? '');

/** Book text for an option: its own entity, or a skill / language / tool looked up by name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function useOptionInfo(spec: ChoiceSpec): (o: Option) => { name: string; meta?: string; entries?: any; e?: any } | undefined {
  const { view } = useApp();
  const pref = preferredSource(view);
  return (o: Option) => {
    const e = o.entity;
    if (e?.weaponCategory) {
      // Weapons: stats line + the mastery property's book text
      return { name: e.name ?? o.label, meta: weaponLine(e), entries: [...masteryEntries(e, view.data.itemMasteries ?? [], pref), ...(e.entries ?? [])] };
    }
    if (e?.entries && spec.kind === 'feat') return { name: o.label, entries: featEntries(e), e };
    if (e?.entries) return { name: spec.kind === 'item' && e.name ? e.name : o.label, entries: e.entries, e };
    const name = o.label.replace(/\s*\(.*\)$/, '').toLowerCase();
    const byName = (list: Any[]) => {
      const hits = list.filter((x) => String(x.name).toLowerCase() === name);
      return hits.find((x) => x.source === pref) ?? hits[0];
    };
    const cat = spec.profCat ?? spec.kind;
    if (cat === 'skill' || cat === 'expertise' || cat === 'mixed') {
      const sk = byName(view.data.skills ?? []);
      if (sk) return { name: sk.name, meta: `Skill · ${ABILITY_NAMES[sk.ability as Ability]}`, entries: sk.entries };
    }
    if (cat === 'language' || cat === 'mixed') {
      const l = byName(view.languages);
      if (l) return { name: l.name, meta: [l.type && `${titleCase(l.type)} language`, l.typicalSpeakers?.length && `Typical speakers: ${stripTags(l.typicalSpeakers.join(', '))}`, l.script && `Script: ${l.script}`].filter(Boolean).join(' · '), entries: l.entries };
    }
    if (cat === 'tool' || cat === 'mixed') {
      const t = findTool(view, name);
      const text = t && toolText(view, t);
      if (t && text?.entries) return { name: t.name, meta: ['Tool', text.ability].filter(Boolean).join(' · '), entries: text.entries };
    }
    return undefined;
  };
}

/** `under`: the row it opens beneath, whose name, book and weapon stats needn't be said again. */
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
      {info.e ? (!under || info.e.level !== undefined || under.detail !== info.e.source) && <OptionMeta e={info.e} /> : info.meta && !under?.entity?.weaponCategory && <p className="xs muted">{info.meta}</p>}
      <Entries entries={info.entries} view={view} />
      {info.e?.entriesHigherLevel && <Entries entries={info.e.entriesHigherLevel} view={view} />}
    </>
  );
}

/** The ability a skill or tool uses ("DEX"). */
function abilityOf(view: DataView, spec: ChoiceSpec, o: Option): string | undefined {
  const cat = spec.profCat ?? spec.kind;
  const name = o.label.replace(/\s*\(.*\)$/, '').toLowerCase();
  const skill = cat === 'language' || cat === 'tool' ? undefined : (view.data.skills ?? []).find((x: Any) => String(x.name).toLowerCase() === name);
  if (skill) return String(skill.ability).toUpperCase();
  const tool = cat === 'mixed' || cat === 'tool' ? findTool(view, name) : undefined;
  return tool && toolText(view, tool).ability?.slice(0, 3).toUpperCase();
}

/** Is this something you already have from elsewhere? Then where it's from, if that's known ("already proficient · Paladin"). */
function hadFrom(o: Option, on: boolean): { from?: string } | undefined {
  const m = !on && o.disabled ? /^already (?:proficient|chosen)(?: · (.+))?$/.exec(o.detail ?? '') : null;
  return m ? { from: m[1] } : undefined;
}

/** One option to tick. What you already have from elsewhere is ticked in gray, with where it's from. */
function Chip({ o, on, full, looking, ability, note, onPick, onLook }: { o: Option; on: boolean; full: boolean; looking?: boolean; ability?: string; note?: boolean; onPick: () => void; onLook: () => void }) {
  const off = !on && (o.disabled || full);
  const had = hadFrom(o, on);
  return (
    <button
      className={`chip ${on ? 'on' : ''} ${off ? 'off' : ''} ${had ? 'had' : ''} ${looking ? 'focus' : ''}`}
      aria-disabled={off || undefined}
      aria-pressed={on}
      onFocus={onLook}
      onClick={() => {
        onLook();
        if (!off) onPick();
      }}
      title={o.detail}
    >
      {o.label}
      {had ? had.from && <i>{had.from}</i> : ability && <span className="ab">{ability}</span>}
      {!had && note && o.detail && <small>{o.detail}</small>}
    </button>
  );
}

/** Short choices: chips pick; clicking (or tabbing to) a chip shows its book text in a card below (skills show their ability instead). */
function ChipChoice({ spec, value, toggle, full }: { spec: ChoiceSpec; value: string[]; toggle: (v: string) => void; full: boolean }) {
  const { view } = useApp();
  const infoOf = useOptionInfo(spec);
  // Skills need no description: the chip shows the skill's ability instead (Intimidation CHA).
  const skills = isSkillSpec(spec);
  const hasInfo = useMemo(() => !skills && spec.options.some((o) => infoOf(o)), [spec.options]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focus, setFocus] = useState<string | undefined>();
  const shown = spec.options.find((o) => o.value === (focus ?? value[value.length - 1]));
  const info = shown && infoOf(shown);
  const listed = spec.options.filter((o) => !o.hidden);
  if (!listed.length) return <p className="small muted" style={{ margin: 0 }}>You have no skill proficiencies yet. Choose those first.</p>;
  return (
    <>
      <div className={`chips ${spec.count === 1 ? 'one' : ''}`}>
        {listed.map((o) => (
          <Chip
            key={o.value}
            o={o}
            on={value.includes(o.value)}
            full={spec.count > 1 && full}
            looking={hasInfo && shown?.value === o.value}
            ability={skills ? abilityOf(view, spec, o) : undefined}
            note={!skills || !!spec.upgrade}
            onPick={() => toggle(o.value)}
            onLook={() => setFocus(o.value)}
          />
        ))}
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
  const [open, setOpen, picked] = useOpen(done, inc ? [spec.id, inc.id] : [spec.id]);
  const nameOf = (a: string) => ABILITY_NAMES[a as Ability] ?? a;

  if (!open) {
    const text = inc ? picks.map((a, i) => `${nameOf(a)} +${inc.weights[i]}`).join(', ') : (chosen?.label ?? '');
    return embedded ? <ChosenText id={spec.id} text={text} onChange={() => setOpen(true)} /> : <ClosedChoice spec={spec} text={text} onChange={() => setOpen(true)} />;
  }

  const setMode = (o: Option) => {
    setChoice(spec.id, [o.value]);
    // Keep the abilities already picked, as far as they fit the new amounts.
    const to = o.increase;
    if (!to || to.all) picked();
    else setChoice(to.id, (char.choices[to.id] ?? []).filter((a) => to.from.includes(a)).slice(0, to.weights.length));
  };
  const setPicks = (next: string[]) => {
    if (!inc) return;
    if (modes && !chosen && mode) setChoice(spec.id, [mode.value]);
    setChoice(inc.id, next);
    picked();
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

/**
 * A long list of skills, tools or languages: a tab per kind over a short grid, and the text of the one you're reading below.
 * Every tab takes the room of the longest one, and the text that of the longest text, so nothing moves while you choose.
 */
function TabbedChoice({ spec, value, toggle, full }: { spec: ChoiceSpec; value: string[]; toggle: (v: string) => void; full: boolean }) {
  const { view } = useApp();
  const infoOf = useOptionInfo(spec);
  const { tabs, longest, abilities } = useMemo(() => {
    const kindOf = (o: Option) => {
      const cat = spec.profCat === 'mixed' ? o.value.split(':')[0] : (spec.profCat ?? spec.kind);
      if (cat === 'skill') return 'Skills';
      if (cat !== 'tool') return 'Languages';
      return TOOL_KINDS[baseType(findTool(view, o.label.toLowerCase())?.type)] ?? TOOL_KINDS.T;
    };
    const size = (o: Option) => JSON.stringify(infoOf(o)?.entries ?? '').length;
    return {
      tabs: ['Skills', ...Object.values(TOOL_KINDS), 'Languages'].map((name) => ({ name, options: spec.options.filter((o) => kindOf(o) === name) })).filter((t) => t.options.length),
      longest: spec.options.reduce((a, b) => (size(b) > size(a) ? b : a)),
      abilities: new Map(spec.options.map((o) => [o.value, abilityOf(view, spec, o)])),
    };
  }, [spec.options]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('');
  const [look, setLook] = useState<string | undefined>();
  const shown = spec.options.find((o) => o.value === (look ?? value.find((v) => spec.options.some((x) => x.value === v)))) ?? tabs[0].options[0];
  const [tab, setTab] = useState(() => tabs.find((t) => t.options.includes(shown))?.name);
  const current = tabs.find((t) => t.name === tab) ?? tabs[0];
  const found = q.trim() ? spec.options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : undefined;

  const openTab = (t: (typeof tabs)[number]) => {
    setTab(t.name);
    setQ('');
    setLook((t.options.find((o) => value.includes(o.value)) ?? t.options[0]).value);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (tabs.indexOf(current) + step + tabs.length) % tabs.length;
    openTab(tabs[i]);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  const grid = (options: Option[]) => (
    <div className={`chips cols ${spec.count === 1 ? 'one' : ''}`}>
      {options.map((o) => (
        <Chip
          key={o.value}
          o={o}
          on={value.includes(o.value)}
          full={spec.count > 1 && full}
          looking={shown.value === o.value}
          ability={abilities.get(o.value)}
          onPick={() => toggle(o.value)}
          onLook={() => setLook(o.value)}
        />
      ))}
    </div>
  );
  const text = (o: Option) => {
    const info = infoOf(o);
    return (
      <>
        <div>
          <h4>{info?.name ?? o.label}</h4>
          <p className="xs muted">{[info?.meta, o.disabled && !value.includes(o.value) && o.detail].filter(Boolean).join(' · ')}</p>
        </div>
        <div>{info?.entries && <Entries entries={info.entries} view={view} />}</div>
      </>
    );
  };
  return (
    <>
      <div className="tb-bar">
        {tabs.length > 1 && (
          <div className="tabs" role="tablist" onKeyDown={onKey}>
            {tabs.map((t) => {
              const n = t.options.filter((o) => value.includes(o.value)).length;
              const on = !found && t === current;
              return (
                <button key={t.name} role="tab" aria-selected={on} tabIndex={t === current ? 0 : -1} className={on ? 'on' : ''} onClick={() => openTab(t)}>
                  {t.name}
                  {n ? <b aria-label={`${n} chosen`}>{n}</b> : <small>{t.options.length}</small>}
                </button>
              );
            })}
          </div>
        )}
        <input placeholder="Search…" aria-label={`Search: ${spec.label}`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="tb-panes">
        {tabs.map((t) => (
          <div key={t.name} role={tabs.length > 1 ? 'tabpanel' : undefined} aria-label={t.name} className={`${found || t !== current ? 'away' : ''} ${t.options.length > 30 ? 'long' : ''}`}>
            {grid(t.options)}
          </div>
        ))}
        {found && <div className="found">{found.length ? grid(found) : <p className="muted">No matches</p>}</div>}
      </div>
      <div className="tb-info">
        <div className="entries">{text(shown)}</div>
        <div className="entries away" aria-hidden="true">
          {text(longest)}
        </div>
      </div>
    </>
  );
}

/** A stats line that wraps only between its parts: never a dot at the start of a line, or "2" without its "lb.". */
const keepTogether = (line: string) => line.replace(/ (?=·|\(|lb\.)/g, '\u00a0');

function BigList({ spec, value, toggle, full }: { spec: ChoiceSpec; value: string[]; toggle: (v: string) => void; full: boolean }) {
  const infoOf = useOptionInfo(spec);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState<Option | undefined>();
  const [onlySel, setOnlySel] = useState(false);
  const [level, setLevel] = useState<string>('');
  const levels = useMemo(() => [...new Set(spec.options.map((o) => o.detail).filter(Boolean))] as string[], [spec.options]);
  const list = spec.options.filter(
    (o) => !o.hidden && (!q || o.label.toLowerCase().includes(q.toLowerCase())) && (!onlySel || value.includes(o.value)) && (!level || o.detail === level),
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
              const had = hadFrom(o, on);
              return (
                <Fragment key={o.value}>
                  <li
                    className={`${on ? 'sel' : ''} ${shown?.value === o.value ? 'focus' : ''} ${warn ? 'warnopt' : ''} ${had ? 'had' : ''}`}
                    onClick={() => setFocus(focus?.value === o.value && isPhone() ? undefined : o)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFocus(o))}
                    tabIndex={0}
                    title={had ? o.detail : 'Show its description'}
                  >
                    <input
                      type={spec.count === 1 ? 'radio' : 'checkbox'}
                      checked={on}
                      disabled={!on && (o.disabled || (full && spec.count > 1))}
                      onChange={() => toggle(o.value)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Choose ${o.label}`}
                    />
                    <span className="nm">
                      {o.label}
                      {o.entity?.weaponCategory && <small>{keepTogether(weaponLine(o.entity))}</small>}
                    </span>
                    {o.detail && <span className="d">{had?.from ? <i>{had.from}</i> : o.detail}</span>}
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
