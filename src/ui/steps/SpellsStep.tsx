import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isConcentration, isRitual, spellCastingTime, spellComponentsText, spellDurationText, spellRangeText, spellShortLine, spellTypeLine } from '../../data/spellText';
import { ABILITY_NAMES, type Ability, type Any, refOf, signed } from '../../data/util';
import { preparesOwn } from '../../rules/analyze';
import { spellLook } from '../../data/spellArt';
import { type SpellGroup, type SpellList, castingFeature, nextSpellLevel, slotRule, spellGroups, togglePick } from '../../rules/spellGroups';
import { maxSpellLevel, onClassList } from '../../rules/spellcasting';
import { picksNeeded } from '../../rules/types';
import { Art, fluffArt, initials, pathArt } from '../Art';
import { ChoiceList, ChoiceProblems } from '../Choice';
import { choiceProgress } from '../choiceProgress';
import { useApp } from '../context';
import { Entries, InlineText } from '../Entries';
import { Icon } from '../Icon';
import { sourceName } from './common';

type Tab = number | 'locked';
/** Three panes side by side, two (a spell opens in the list), or everything in one column (phones). */
type Layout = 'three' | 'two' | 'one';

export function SpellsStep() {
  const { sheet, char } = useApp();
  const groups = spellGroups(sheet, char.choices);
  const [key, setKey] = useState<string>();
  const [jump, setJump] = useState<{ list: string }>();
  const group = groups.find((g) => g.key === key) ?? groups[0];

  // A to-do was clicked: open the class and list it belongs to.
  const latest = useRef(groups);
  useEffect(() => {
    latest.current = groups;
  });
  useEffect(() => {
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const g = latest.current.find((x) => x.lists.some((l) => l.id === id) || x.questions.some((q) => q.id === id));
      if (!g) return;
      setKey(g.key);
      setJump({ list: id });
    };
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, []);

  if (!group)
    return (
      <div>
        <p className="muted">
          {char.levels.length ? 'Your character has no spells to choose right now.' : 'Choose a class first.'} Spellcasting classes, some species and feats like Magic Initiate add choices here.
        </p>
      </div>
    );
  return (
    <SpellPanes
      key={group.key}
      group={group}
      jump={jump}
      tabs={groups.length > 1 && <GroupTabs groups={groups} current={group.key} onPick={(k) => (setKey(k), setJump(undefined))} />}
    />
  );
}

/** One tab per spellcasting class, and one for spells from species, feats and features. */
function GroupTabs({ groups, current, onPick }: { groups: SpellGroup[]; current: string; onPick: (key: string) => void }) {
  const { view, ui, char } = useApp();
  return (
    <div className="ctabs sps-groups" role="tablist">
      {groups.map((g) => {
        const left = [...g.lists.flatMap((l) => l.spec ?? []), ...g.questions].reduce((n, s) => {
          const p = choiceProgress(s, char.choices[s.id] ?? []);
          return n + Math.max(0, p.need - p.have);
        }, 0);
        return (
          <button key={g.key} role="tab" aria-selected={g.key === current} className={`ctab ${g.key === current ? 'on' : ''}`} onClick={() => onPick(g.key)}>
            {g.st && <Art art={fluffArt(view, 'class', g.st.cls)} show={ui.showArt} mono={initials(g.name)} />}
            <span>
              <b>{g.name}</b>
              {left > 0 && <small> {left} to choose</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** How far down the face is in each class picture, as a share of the picture's width, so the banner can centre on it. */
const FACE: Record<string, number> = {
  'Artificer|EFA': 0.24,
  'Artificer|TCE': 0.2,
  'Bard|PHB': 0.15,
  'Bard|XPHB': 0.14,
  'Cleric|PHB': 0.49,
  'Cleric|XPHB': 0.3,
  'Druid|PHB': 0.24,
  'Druid|XPHB': 0.43,
  'Fighter|PHB': 0.21,
  'Fighter|XPHB': 0.42,
  'Paladin|PHB': 0.3,
  'Paladin|XPHB': 0.28,
  'Ranger|PHB': 0.24,
  'Ranger|XPHB': 0.27,
  'Rogue|PHB': 0.38,
  'Rogue|XPHB': 0.32,
  'Sorcerer|PHB': 0.27,
  'Sorcerer|XPHB': 0.16,
  'Warlock|PHB': 0.47,
  'Warlock|XPHB': 0.62,
  'Wizard|PHB': 0.25,
  'Wizard|XPHB': 0.24,
};

const levelName = (l: number) => (l === 0 ? 'Cantrips' : `Level ${l}`);
const byName = (a: Any, b: Any) => a.name.localeCompare(b.name);

/** The spells a list shows: what you can choose, plus the ones you're given. */
function spellsOf(list: SpellList): Any[] {
  const seen = new Map<string, Any>();
  for (const o of list.spec?.options ?? []) if (o.entity) seen.set(o.value, o.entity);
  for (const g of list.given) seen.set(refOf(g.spell), g.spell);
  return [...seen.values()].sort((a, b) => a.level - b.level || byName(a, b));
}

/** Where to start: the first list that still needs spells, else the last one. */
const startList = (g: SpellGroup, choices: Record<string, string[]>) => (g.lists.find((l) => l.spec && !choiceProgress(l.spec, choices[l.id] ?? []).done) ?? g.lists[g.lists.length - 1])?.id;

function SpellPanes({ group, jump, tabs }: { group: SpellGroup; jump?: { list: string }; tabs: ReactNode }) {
  const { view, char, sheet, setChoice, ui } = useApp();
  const st = group.st;
  const [listId, setListId] = useState(() => startList(group, char.choices));
  const [tabOf, setTabOf] = useState<Record<string, Tab>>({});
  const [focus, setFocus] = useState<string>();
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<'rule' | 'mine'>();
  const [reveal, setReveal] = useState<{ ref: string; jump: boolean }>();

  const [seenJump, setSeenJump] = useState<typeof jump>();
  if (jump !== seenJump) {
    setSeenJump(jump);
    if (jump && group.lists.some((l) => l.id === jump.list)) {
      setListId(jump.list);
      setFocus(undefined);
      setQ('');
    }
  }

  const list = group.lists.find((l) => l.id === listId) ?? group.lists[0];
  const picksOf = (l: SpellList) => (char.choices[l.id] ?? []).filter((v) => l.spec?.options.some((o) => o.value === v));
  const picks = list ? picksOf(list) : [];
  const spells = list ? spellsOf(list) : [];
  const noClassList = (s: Any) => !!list?.spec?.options.find((o) => o.value === refOf(s))?.noClassList;
  const levels = [...new Set(spells.map((s) => s.level as number))];
  const leveled = !!list && ['book', 'prepared', 'known'].includes(list.role);
  const next = st && leveled ? nextSpellLevel(st) : undefined;
  const wanted = list && tabOf[list.id];
  const tab: Tab | undefined = wanted === 'locked' ? (next ? wanted : levels[0]) : wanted !== undefined && levels.includes(wanted) ? wanted : levels[0];
  const shown = spells.filter((s) => s.level === tab && s.name.toLowerCase().includes(q.trim().toLowerCase()));

  const root = useRef<HTMLDivElement>(null);
  const layout = usePaneLayout(root);
  const inline = layout !== 'three';
  // Beside the list there's always a spell to read; in one column a spell opens only when you click it.
  const reading = spells.find((s) => refOf(s) === focus && s.level === tab) ?? (inline ? undefined : shown[0]);
  const feature = st && castingFeature(sheet, st);
  const rule = feature && leveled ? slotRule(feature.entries, list.role) : undefined;

  const openList = (id: string) => {
    setListId(id);
    setFocus(undefined);
    setQ('');
  };
  const read = (ref: string, l: SpellList, level: number, jumpTo = false) => {
    setListId(l.id);
    setTabOf((t) => ({ ...t, [l.id]: level }));
    if (jumpTo) setQ('');
    setFocus(ref);
    setReveal({ ref, jump: jumpTo });
  };
  const toggle = (l: SpellList, ref: string) => {
    const value = l.spec && togglePick(l.spec, char.choices[l.id] ?? [], ref);
    if (!value) return;
    setListId(l.id);
    setChoice(l.id, value);
    // A spell that leaves the spellbook can't stay prepared.
    const prepared = l.role === 'book' && !value.includes(ref) && group.lists.find((x) => x.role === 'prepared');
    if (prepared) setChoice(prepared.id, (char.choices[prepared.id] ?? []).filter((x) => x !== ref));
  };
  /** Why a spell can't be ticked. */
  const whyNot = (l: SpellList, s: Any): string => {
    const ref = refOf(s);
    if (picksOf(l).includes(ref)) return '';
    const given = l.given.find((g) => refOf(g.spell) === ref);
    if (given) return given.how;
    if (l.spec?.options.find((o) => o.value === ref)?.disabled) return `Level ${s.level} limit reached`;
    if (l.spec && l.spec.count > 1 && picksOf(l).length >= l.spec.count) return l.role === 'other' ? 'All chosen' : `${l.label} full`;
    return '';
  };

  useLayoutEffect(() => {
    if (!reveal) return;
    const row = root.current?.querySelector<HTMLElement>('.sps-row.focus');
    if (row) revealRow(row, layout, reveal.jump);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  const card = (s: Any) => (
    <>
      <i className="base" />
      <SpellCard spell={s} named={!inline} noClassList={noClassList(s)} />
      <div className="sps-foot">
        {whyNot(list, s) ? (
          <span className="why">{whyNot(list, s)}</span>
        ) : (
          <button className={`btn ${picks.includes(refOf(s)) ? 'secondary' : ''}`} onClick={() => toggle(list, refOf(s))}>
            {picks.includes(refOf(s)) ? 'Remove' : list.role === 'other' || list.role === 'arcanum' ? 'Choose' : `Add to ${list.label.toLowerCase()}`}
          </button>
        )}
      </div>
    </>
  );
  const mine = list && <YourSpells list={list} picks={picks} spells={spells} reading={reading && refOf(reading)} onRead={(s) => (setDialog(undefined), read(refOf(s), list, s.level, true))} onRemove={(ref) => toggle(list, ref)} />;
  const readMore = feature && (
    <button className="sps-more" onClick={() => setDialog('rule')}>
      Read more
    </button>
  );
  const manual = st && group.lists.some((l) => l.role === 'book') && leveled && (
    <label className="check small sps-manual">
      <input type="checkbox" checked={preparesOwn(char, st.ref)} onChange={(e) => setChoice(`spells:${st.ref}:prepared-manual`, e.target.checked ? ['1'] : [])} />
      Leave prepared spells for me to fill in (your spellbook spells are left unticked on the sheet)
    </label>
  );
  const ruleText = leveled && (rule || readMore) && (
    <p className="sps-rule">
      {rule} {readMore}
    </p>
  );

  const artCls = st?.cls ?? sheet.analysis.classes[0]?.cls;
  const art = ui.showArt ? fluffArt(view, 'class', artCls)?.url : undefined;
  const artStyle = art ? ({ '--pic': `url("${art}")`, '--face': FACE[refOf(artCls)] ?? 0.25 } as CSSProperties) : undefined;

  const count = (l: SpellList) => (
    <span className="c">
      <b>{l.spec ? picksOf(l).length : l.given.length}</b>
      {l.spec && ` / ${l.spec.count}`}
    </span>
  );
  const lists = group.lists.length > 1 && (
    <div className="sps-lists" role="tablist">
      {group.lists.map((l) => (
        <button key={l.id} role="tab" aria-selected={l === list} className={l === list ? 'on' : ''} onClick={() => openList(l.id)}>
          <span className="top">
            <span className="k">
              {l.label}
              {l.hint && <small>{l.hint}</small>}
            </span>
            {count(l)}
          </span>
          <span className="meter">
            <i style={{ width: `${l.spec ? Math.min(100, (100 * picksOf(l).length) / Math.max(1, l.spec.count)) : 100}%` }} />
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className={`sps ${layout} ${art ? 'has-art' : ''}`} ref={root}>
      {tabs}
      <div className="sps-grid">
        {art && layout !== 'one' && <div className="sps-art" style={artStyle} />}
        <div className="sps-side" onScroll={(e) => e.currentTarget.classList.toggle('scrolled', e.currentTarget.scrollTop > 4)}>
          {art && layout === 'one' && <div className="sps-art" style={artStyle} />}
          <h2>{st ? `${st.cls.name} spellcasting` : group.name}</h2>
          {st && <div className="sub">{[st.sub?.name, `Level ${st.level}`].filter(Boolean).join(' · ')}</div>}
          {st && <CasterStats group={group} />}
          {layout !== 'one' && mine}
          {ruleText}
          {manual}
        </div>
        <div className="sps-top">
          {group.questions.length > 0 && <ChoiceList specs={group.questions} />}
          {lists}
        </div>
        {list && (
          <div className="sps-main" data-choice={list.id} key={list.id}>
            <div className="sps-head">
              {layout === 'one' && (
                <div className="sps-mine">
                  <span>{list.title}</span>
                  {count(list)}
                  <button className="sps-more" onClick={() => setDialog('mine')}>
                    Review
                  </button>
                </div>
              )}
              {(levels.length > 1 || next) && (
                <div className="sps-levels" role="tablist">
                  {levels.map((l) => {
                    const n = spells.filter((s) => s.level === l && picks.includes(refOf(s))).length;
                    return (
                      <button key={l} role="tab" aria-selected={tab === l} className={tab === l ? 'on' : ''} onClick={() => (setTabOf({ ...tabOf, [list.id]: l }), setFocus(undefined), setQ(''))}>
                        {levelName(l)}
                        {n > 0 && <small>{n} chosen</small>}
                      </button>
                    );
                  })}
                  {next && (
                    <button role="tab" aria-selected={tab === 'locked'} className={`locked ${tab === 'locked' ? 'on' : ''}`} onClick={() => (setTabOf({ ...tabOf, [list.id]: 'locked' }), setFocus(undefined))}>
                      <Icon name="padlock" /> Level {next.spellLevel}
                    </button>
                  )}
                </div>
              )}
              {tab !== 'locked' && spells.length > 0 && (
                <input
                  className="sps-search"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={`Search ${spells.filter((s) => s.level === tab).length} ${tab === 0 ? 'cantrips' : `level ${tab} spells`}…`}
                  aria-label="Search spells"
                />
              )}
              {list.spec && <ChoiceProblems spec={list.spec} value={char.choices[list.id] ?? []} />}
              {list.note && tab !== 'locked' && <p className="sps-note">{list.note.charAt(0).toUpperCase() + list.note.slice(1)}</p>}
            </div>
            <div className="sps-list" key={`${list.id}:${tab}`}>
              {tab === 'locked' && next && st ? (
                <div className="sps-lock">
                  <b>
                    Level {next.spellLevel} spells unlock at {st.cls.name} level {next.classLevel}
                  </b>
                  {rule} {readMore}
                </div>
              ) : (
                <ul>
                  {shown.map((s) => {
                    const ref = refOf(s);
                    const on = picks.includes(ref);
                    const why = whyNot(list, s);
                    const given = list.given.some((g) => refOf(g.spell) === ref);
                    const open = reading === s;
                    return (
                      <SpellRow
                        key={ref}
                        spell={s}
                        noClassList={noClassList(s)}
                        on={on}
                        given={given}
                        why={why}
                        open={open}
                        body={open && inline ? card(s) : undefined}
                        onRead={() => (inline && open ? setFocus(undefined) : read(ref, list, s.level))}
                        onToggle={() => toggle(list, ref)}
                      />
                    );
                  })}
                  {!shown.length && <li className="none">{q ? 'No matches' : 'No spells to choose at this level.'}</li>}
                </ul>
              )}
            </div>
          </div>
        )}
        {layout === 'three' && (
          <div className={`sps-reader ${reading && tab !== 'locked' ? 'paper' : ''}`} key={reading && refOf(reading)}>
            {reading && tab !== 'locked' && card(reading)}
          </div>
        )}
      </div>
      {dialog === 'rule' && feature && (
        <Dialog title={feature.name} eyebrow={`${st!.cls.name} · ${sourceName(view, (feature.source.startsWith(`${st!.cls.name} `) ? st!.cls : st!.sub)?.source)}`} onClose={() => setDialog(undefined)}>
          <div className="entries">
            <Entries entries={feature.entries} view={view} />
          </div>
        </Dialog>
      )}
      {dialog === 'mine' && (
        <Dialog title={group.name} onClose={() => setDialog(undefined)}>
          <div className="sps-side">{mine}</div>
        </Dialog>
      )}
    </div>
  );
}

/** Ability, save DC and attack over the spell slots. */
function CasterStats({ group }: { group: SpellGroup }) {
  const { sheet } = useApp();
  const st = group.st!;
  const ab = st.caster?.ability as Ability | undefined;
  const pact = st.caster?.progression === 'pact';
  const slots = pact ? [] : sheet.slots.map((n, i) => ({ n, label: `Level ${i + 1} slots` })).filter((x) => x.n > 0);
  if (pact && sheet.pact) slots.push({ n: sheet.pact.count, label: `Level ${sheet.pact.level} pact slots` });
  if (!ab) return null;
  const mod = sheet.abilities[ab].mod;
  return (
    <div className="sps-stats">
      <div>
        <span>
          <b>{signed(mod)}</b>
          <small>{ABILITY_NAMES[ab]}</small>
        </span>
        <span>
          <b>{8 + sheet.profBonus + mod}</b>
          <small>Save DC</small>
        </span>
        <span>
          <b>{signed(sheet.profBonus + mod)}</b>
          <small>Attack</small>
        </span>
      </div>
      {slots.length > 0 && maxSpellLevel(st.caster!, st.level) > 0 && (
        <div>
          {slots.map((x) => (
            <span key={x.label} aria-label={`${x.n} ${x.label}`}>
              <i className="pips">
                {Array.from({ length: x.n }, (_, i) => (
                  <i key={i} />
                ))}
              </i>
              <small>{x.label}</small>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** What you've chosen for a list, by level, with the spells you're given. */
function YourSpells({ list, picks, spells, reading, onRead, onRemove }: { list: SpellList; picks: string[]; spells: Any[]; reading?: string; onRead: (s: Any) => void; onRemove: (ref: string) => void }) {
  const { view, ui } = useApp();
  const given = new Map(list.given.map((g) => [refOf(g.spell), g]));
  const mine = spells.filter((s) => picks.includes(refOf(s)) || given.has(refOf(s)));
  const left = list.spec ? picksNeeded(list.spec) - picks.length : 0;
  const levels = [...new Set(mine.map((s) => s.level as number))];
  return (
    <div className="sps-yours">
      <h3>
        {list.title} {list.spec && <small>{`${picks.length} / ${list.spec.count}`}</small>}
      </h3>
      <div className={`piles ${levels.length > 1 ? 'two' : ''}`}>
        {levels.map((l) => {
          const pile = [...mine.filter((s) => s.level === l && !given.has(refOf(s))), ...mine.filter((s) => s.level === l && given.has(refOf(s)))];
          return (
            <div key={l}>
              {(l > 0 || list.role !== 'cantrips') && <div className="lv">{levelName(l)}</div>}
              <ul className="pile">
                {pile.map((s, i) => {
                  const g = given.get(refOf(s));
                  const look = spellLook(s);
                  return (
                    <li key={refOf(s)} className={`${g ? 'given' : ''} ${reading === refOf(s) ? 'cur' : ''}`} style={{ '--sc': look.school.color } as CSSProperties}>
                      <button className="n" onClick={() => onRead(s)}>
                        <span>
                          {s.name.replace('/', '/\u200b')}
                          {g && <small className="from">{g.how === 'Always prepared' ? g.from : `${g.from} · ${g.how.toLowerCase()}`}</small>}
                        </span>
                      </button>
                      <i className="gem" title={look.school.name}>
                        <Icon name={look.school.icon} />
                      </i>
                      {!g && (
                        <button className="x" onClick={() => onRemove(refOf(s))} aria-label={`Remove ${s.name}`} title="Remove">
                          ✕
                        </button>
                      )}
                      {i === pile.length - 1 && <Art className="pt" art={pathArt(view, look.path)} show={ui.showArt} style={{ '--y': `${look.y}%` } as CSSProperties} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {left > 0 && <p className="left">{left} to choose</p>}
    </div>
  );
}

function SpellRow({ spell, noClassList, on, given, why, open, body, onRead, onToggle }: { spell: Any; noClassList: boolean; on: boolean; given: boolean; why: string; open: boolean; body?: ReactNode; onRead: () => void; onToggle: () => void }) {
  return (
    <>
      <li className={`sps-row ${on ? 'sel' : ''} ${open ? 'focus' : ''}`} onClick={onRead}>
        <input type="checkbox" checked={on || given} disabled={!on && !!why} onChange={onToggle} onClick={(e) => e.stopPropagation()} aria-label={`Choose ${spell.name}`} />
        <button className="nm" aria-expanded={open} onClick={(e) => (e.stopPropagation(), onRead())}>
          {spell.name}
          {isConcentration(spell) && <abbr title="Concentration">C</abbr>}
          {isRitual(spell) && <abbr title="Ritual">R</abbr>}
          {noClassList && <small>No Class List</small>}
        </button>
        {why ? <span className="why">{why}</span> : <span className="ln">{spellShortLine(spell)}</span>}
      </li>
      {body && <li className="sps-open paper">{body}</li>}
    </>
  );
}

/** `named`: with the spell's name on it; a card that opens under its row has it right above. */
function SpellCard({ spell: s, named, noClassList }: { spell: Any; named: boolean; noClassList: boolean }) {
  const { view, ui } = useApp();
  const { school, path, y } = spellLook(s);
  const classes = view.classes.filter((c) => c.edition === 'one' && c.casterProgression && !/sidekick/i.test(c.name) && onClassList(view, s, c)).map((c) => String(c.name));
  return (
    <article className="sps-card" style={{ '--sc': school.color, '--y': `${y}%` } as CSSProperties}>
      <header>
        <div>
          {named && <h3>{s.name}</h3>}
          <div className="type">
            {spellTypeLine(s, [...new Set(classes)])}
            {noClassList && <div>No Class List</div>}
          </div>
        </div>
        <i className="gem" title={school.name}>
          <Icon name={school.icon} />
        </i>
      </header>
      {ui.showArt && <Art className="pt" art={pathArt(view, path)} show />}
      <div className="sps-facts">
        <div>
          <b>Casting Time:</b> <InlineText text={spellCastingTime(s)} view={view} />
        </div>
        <div>
          <b>Range:</b> {spellRangeText(s)}
        </div>
        <div>
          <b>Components:</b> {spellComponentsText(s)}
        </div>
        <div>
          <b>Duration:</b> {spellDurationText(s)}
        </div>
      </div>
      <div className="entries">
        <Entries entries={s.entries} view={view} />
        {s.entriesHigherLevel && <Entries entries={s.entriesHigherLevel} view={view} />}
      </div>
      <p className="eyebrow">
        {sourceName(view, s.source)}
        {s.page ? ` · p. ${s.page}` : ''}
      </p>
    </article>
  );
}

function Dialog({ title, eyebrow, onClose, children }: { title: string; eyebrow?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel modal sps-dialog" role="dialog" aria-label={title}>
        <div className="modal-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          <div className="spacer" />
          <button className="btn secondary sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="pad">{children}</div>
      </div>
    </div>
  );
}

/** Brings the spell you opened into view: inside its list, or on phones below the bar that stays on top. */
function revealRow(row: HTMLElement, layout: Layout, jump: boolean) {
  if (layout === 'one') {
    const head = document.querySelector<HTMLElement>('.sps-head');
    const under = (document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? 0) + (head?.offsetHeight ?? 0);
    // Measure where the row really is, not where it's being held.
    row.style.position = 'static';
    const top = row.getBoundingClientRect().top;
    row.style.position = '';
    if (jump || top < under || top > innerHeight * 0.45) window.scrollTo({ top: top + scrollY - under - 4, behavior: jump ? 'auto' : 'smooth' });
    return;
  }
  const box = row.closest<HTMLElement>('.sps-list');
  if (!box) return;
  const top = row.offsetTop - box.offsetTop;
  const body = row.nextElementSibling?.classList.contains('sps-open') ? (row.nextElementSibling as HTMLElement).offsetHeight : 0;
  if (jump) box.scrollTo({ top: Math.max(0, top - box.clientHeight / 4) });
  else if (top < box.scrollTop || top + row.offsetHeight + body > box.scrollTop + box.clientHeight) box.scrollTo({ top: Math.max(0, top - 6), behavior: 'smooth' });
}

/** Picks the layout for the room there is, and sizes the panes to fill the window so each scrolls on its own. */
function usePaneLayout(root: React.RefObject<HTMLDivElement | null>): Layout {
  const [layout, setLayout] = useState<Layout>('three');
  const fit = useCallback(() => {
    const el = root.current;
    const grid = el?.querySelector<HTMLElement>('.sps-grid');
    if (!el || !grid) return;
    const w = el.clientWidth;
    setLayout(window.innerWidth <= 820 || w < 640 ? 'one' : w < 980 ? 'two' : 'three');
    const main = el.closest<HTMLElement>('.wmain');
    const box = grid.getBoundingClientRect();
    const mbox = main?.getBoundingClientRect();
    const top = el.querySelector<HTMLElement>('.sps-top')?.offsetHeight ?? 0;
    const foot = main?.querySelector<HTMLElement>('.footbar')?.offsetHeight ?? 0;
    const side = Math.max(top + 380, window.innerHeight - (box.top + window.scrollY) - foot - 18);
    const set = (k: string, v: number) => el.style.setProperty(k, `${Math.round(v)}px`);
    set('--side-h', side);
    set('--pane-h', side - top);
    set('--room', mbox?.width ?? w);
    set('--lift', mbox ? box.top - mbox.top : 0);
    set('--head-h', el.querySelector<HTMLElement>('.sps-head')?.offsetHeight ?? 0);
  }, [root]);
  useLayoutEffect(fit);
  useEffect(() => {
    const ro = new ResizeObserver(fit);
    if (root.current) ro.observe(root.current);
    ro.observe(document.body);
    window.addEventListener('resize', fit);
    // Phones: the bar over the list gets a background only while it's held at the top.
    const onScroll = () => {
      const head = root.current?.querySelector<HTMLElement>('.sps-head');
      const bar = document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? 0;
      root.current?.classList.toggle('stuck', !!head && head.getBoundingClientRect().top <= bar + 1);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [fit, root]);
  return layout;
}
