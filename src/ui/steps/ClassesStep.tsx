/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { ABILITY_NAMES, type Ability, type Any, refOf, rollDice, titleCase } from '../../data/util';
import { addClass, autoOrder, classLevel, classOrder, levelIndexInfo, moveLevel, removeClass, setClassLevel, setLevelClass, setTotalLevel } from '../../model/levels';
import { multiclassProblem } from '../../rules/analyze';
import type { ChoiceSpec } from '../../rules/types';
import { Art, fluffArt, initials } from '../Art';
import { Choice, ChoiceList } from '../Choice';
import { AppliedList, sourceAbbr, sourceName } from './common';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
import { parseSubclassFeatureRef, subclassFeatureKey } from '../../data/loader';

function isIncomplete(spec: ChoiceSpec, choices: Record<string, string[]>): boolean {
  const vals = (choices[spec.id] ?? []).filter((v) => v && spec.options.some((o) => o.value === v));
  return vals.length < Math.min(spec.count, spec.options.length);
}

function scoresOf(sheet: ReturnType<typeof useApp>['sheet']): Record<Ability, number> {
  return Object.fromEntries(Object.entries(sheet.abilities).map(([k, v]) => [k, v.score])) as Record<Ability, number>;
}

function ClassPicker({ onClose, inline }: { onClose?: () => void; inline?: boolean }) {
  const { view, char, setChar, sheet, ui } = useApp();
  const [hover, setHover] = useState<Any | undefined>();
  const scores = scoresOf(sheet);
  const isMulti = char.levels.length > 0;
  const current = char.classes.map((c) => c.ref);
  const existingProblems = isMulti ? sheet.analysis.classes.map((st) => ({ name: st.cls.name, problem: multiclassProblem(st.cls, scores) })).filter((x) => x.problem) : [];

  const grid = (
    <div className="class-grid">
      {view.classes.map((cls) => {
        const ref = refOf(cls);
        const have = current.includes(ref);
        const problem = isMulti ? multiclassProblem(cls, scores) : null;
        return (
          <button
            key={ref}
            className={`pick ${have ? 'have' : ''} ${problem ? 'no' : ''}`}
            disabled={have || char.levels.length >= 20}
            onMouseEnter={() => setHover(cls)}
            onClick={() => {
              setChar((c) => addClass(c, ref));
              onClose?.();
            }}
          >
            <Art art={fluffArt(view, 'class', cls)} show={ui.showArt} mono={initials(cls.name)} />
            <div className="b">
              <b>{cls.name}</b>
              <div className="xs muted">
                {sourceAbbr(view, cls.source)} · d{cls.hd?.faces ?? '?'}
              </div>
              {have ? (
                <div className="req ok">✓ already taken ({classLevel(char, ref)})</div>
              ) : isMulti ? (
                problem ? (
                  <div className="req no">✗ needs {problem}</div>
                ) : (
                  <div className="req ok">✓ meets requirements</div>
                )
              ) : null}
            </div>
          </button>
        );
      })}
    </div>
  );

  const preview = hover && (
    <div className="pad entries" style={{ borderTop: '1px solid var(--border)' }}>
      <h3>{hover.name}</h3>
      <Lore fluff={view.fluffOf('class', hover)} view={view} max={1} />
    </div>
  );

  if (inline)
    return (
      <div className="panel">
        <div className="pad" style={{ paddingBottom: 0 }}>
          <h3>Choose your starting class</h3>
          <p className="small muted">Your first class sets your saving throws, starting proficiencies and maximum hit points at level 1.</p>
        </div>
        {grid}
        {preview}
      </div>
    );

  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="panel modal" role="dialog" aria-label="Add a class">
        <div className="modal-head">
          <h2>Add a class</h2>
          <span className="muted small">Multiclassing needs 13+ in the main ability of your current classes and the new one.</span>
          <div className="spacer" />
          <button className="btn secondary sm" onClick={onClose}>
            Close
          </button>
        </div>
        {existingProblems.length > 0 && (
          <div className="warnbox" style={{ margin: '12px 20px 0' }}>
            Your current classes must also qualify: {existingProblems.map((p) => `${p.name} needs ${p.problem}`).join('; ')}
          </div>
        )}
        {grid}
        {preview}
      </div>
    </div>
  );
}

export function ClassesStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [picker, setPicker] = useState(false);
  const [subPicker, setSubPicker] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [drag, setDrag] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const specs = sheet.analysis.specs.filter((s) => s.step === 'class');
  const order = classOrder(char);
  const info = levelIndexInfo(char);
  const scores = scoresOf(sheet);


  // Feat / optional-feature progressions (Fighting Style, Invocations, Maneuvers…) belong to the level they're first gained.
  const progressionLevel = (specId: string): { ref: string; lvl: number } | undefined => {
    const m = /^cls:(.+?):(fp|of):(sub:)?(.+?)(>|$)/.exec(specId);
    if (!m) return undefined;
    const st = sheet.analysis.classes.find((c) => c.ref === m[1]);
    if (!st) return undefined;
    const owner = m[3] ? st.sub : st.cls;
    const list: Any[] = (m[2] === 'fp' ? owner?.featProgression : owner?.optionalfeatureProgression) ?? [];
    const prog = list.find((p) => p.name === m[4])?.progression;
    for (let l = 1; l <= st.level; l++) {
      const v = Array.isArray(prog) ? prog[l - 1] : Object.entries(prog ?? {}).filter(([k]) => Number(k) <= l).length;
      if (v) return { ref: m[1], lvl: l };
    }
    return undefined;
  };
  const rowSpecs = (ref: string, lvl: number) =>
    specs.filter((s) => {
      if (s.id.startsWith(`cls:${ref}:L${lvl}:`)) return true;
      const p = progressionLevel(s.id);
      return p?.ref === ref && p.lvl === lvl;
    });
  const generalSpecs = specs.filter((s) => !/^cls:.+:L\d+:/.test(s.id) && !progressionLevel(s.id));
  const canMulti = char.settings.multiclass;

  // A to-do jump to a choice inside a timeline row opens that row first.
  useEffect(() => {
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const subFor = id.startsWith('subclass:') ? id.slice('subclass:'.length) : null;
      const row = subFor
        ? info.findIndex((li) => li.cls === subFor && sheet.analysis.classes.find((c) => c.ref === li.cls)?.subclassLevel === li.clsLevel)
        : info.findIndex((li) => rowSpecs(li.cls, li.clsLevel).some((sp) => sp.id === id));
      if (row >= 0) setOpen((o) => ({ ...o, [row]: true }));
    };
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  });

  if (!char.levels.length) return <ClassPicker inline />;

  return (
    <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <span className="muted small">Character level</span>
        <div className="lvl-stepper">
          <button onClick={() => setChar((c) => setTotalLevel(c, c.levels.length - 1))} disabled={char.levels.length <= 1} aria-label="Lower level">
            −
          </button>
          <span>{char.levels.length}</span>
          <button onClick={() => setChar((c) => setTotalLevel(c, c.levels.length + 1))} disabled={char.levels.length >= 20} aria-label="Raise level">
            +
          </button>
        </div>
        <span className="muted small">Proficiency bonus +{sheet.profBonus}</span>
      </div>

      <div className="strip">
        {order.map((ref, i) => {
          const cls = view.findClass(ref);
          const st = sheet.analysis.classes.find((c) => c.ref === ref);
          const pick = char.classes.find((p) => p.ref === ref);
          const lvl = classLevel(char, ref);
          if (!cls) return null;
          const subs = view.subclassesOf(cls);
          const subLevel = st?.subclassLevel;
          const problem = order.length > 1 ? multiclassProblem(cls, scores) : null;
          const needsSub = !!subLevel && lvl >= subLevel && !pick?.subclass;
          const sub = pick?.subclass ? subs.find((x) => `${x.name}|${x.source}` === pick.subclass) ?? (cls.subclasses ?? []).find((x: Any) => `${x.name}|${x.source}` === pick.subclass) : undefined;
          return (
            <div className={`cc ${i === 0 ? 'first' : ''}`} key={ref}>
              <Art art={fluffArt(view, 'class', cls)} show={ui.showArt} mono={initials(cls.name)} />
              {order.length > 1 && (
                <button className="remove" title={`Remove ${cls.name}`} aria-label={`Remove ${cls.name}`} onClick={() => setChar((c) => removeClass(c, ref))}>
                  ×
                </button>
              )}
              <div className="b">
                <div className="row" style={{ gap: 8 }}>
                  <h3>{cls.name}</h3>
                  <div className="spacer" />
                  <div className="lvl-stepper">
                    <button onClick={() => setChar((c) => setClassLevel(c, ref, lvl - 1))} disabled={lvl <= 1} aria-label={`Lower ${cls.name} level`}>
                      −
                    </button>
                    <span>{lvl}</span>
                    <button onClick={() => setChar((c) => setClassLevel(c, ref, lvl + 1))} disabled={char.levels.length >= 20} aria-label={`Raise ${cls.name} level`}>
                      +
                    </button>
                  </div>
                </div>
                <div className="row wrap" style={{ gap: 5 }}>
                  {i === 0 && <span className="tag acc">Starting</span>}
                  <span className="tag">d{cls.hd?.faces}</span>
                  <span className="tag">{sourceAbbr(view, cls.source)}</span>
                  {order.length > 1 && (problem ? <span className="tag warn">✗ {problem}</span> : <span className="tag ok">✓ multiclass</span>)}
                </div>
                {sub ? (
                  <span className="small sub-name" title={sub.name}>
                    {sub.name}
                  </span>
                ) : (
                  <span className="xs" style={{ color: needsSub ? 'var(--warn)' : 'var(--muted)' }}>
                    {needsSub ? `Choose a ${cls.subclassTitle ?? 'subclass'} at ${cls.name} ${subLevel} below` : `${cls.subclassTitle ?? 'Subclass'} at ${cls.name} level ${subLevel ?? '—'}`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {canMulti ? (
          <button className="cc-add" onClick={() => setPicker(true)} disabled={char.levels.length >= 20}>
            <div>
              <b>＋</b>Add class
              <div className="xs">from level 2</div>
            </div>
          </button>
        ) : (
          <div className="cc-add" style={{ cursor: 'default' }}>
            <div className="xs">Multiclassing is off in Settings</div>
          </div>
        )}
      </div>

      {generalSpecs.length > 0 && (
        <div className="panel pad" style={{ marginBottom: 18 }}>
          <h3>Starting proficiencies &amp; class options</h3>
          <ChoiceList specs={generalSpecs} />
        </div>
      )}

      <div className="panel timeline">
        <div className="tl-head">
          <h3>Level timeline</h3>
          <span className="muted small">Order matters: your 1st level sets saves, proficiencies and starting HP. Drag rows or use the arrows to reorder.</span>
          <div className="spacer" />
          {order.length > 1 && (
            <button className="link" onClick={() => setChar(autoOrder)}>
              Auto-order
            </button>
          )}
        </div>
        {info.map((li, i) => {
          const cls = view.findClass(li.cls);
          const st = sheet.analysis.classes.find((c) => c.ref === li.cls);
          if (!cls) return null;
          const sub = st?.sub;
          const subName = sub ? sub.shortName ?? sub.name : undefined;
          const feats = sheet.features.filter(
            (f) => f.level === li.clsLevel && (f.source === `${cls.name} ${li.clsLevel}` || (subName && f.source === `${subName} ${li.clsLevel}`)),
          );
          const rs = rowSpecs(li.cls, li.clsLevel);
          const needsSub = st?.subclassLevel === li.clsLevel && !sub;
          const pending = rs.filter((s) => isIncomplete(s, char.choices)).length + (needsSub ? 1 : 0);
          const isOpen = open[i] ?? (pending > 0 && rs.length > 0);
          const hp = sheet.hpPerLevel[i];
          const isMcRow = i > 0 && li.clsLevel === 1;
          const mcGained = cls.multiclassing?.proficienciesGained;
          return (
            <div
              key={i}
              className={`tl-row ${isOpen ? 'open' : ''} ${pending ? 'need' : ''} ${dragOver === i ? 'dragover' : ''}`}
              draggable
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(i);
              }}
              onDragLeave={() => setDragOver(null)}
              onDrop={() => {
                if (drag !== null && drag !== i) setChar((c) => moveLevel(c, drag, i));
                setDrag(null);
                setDragOver(null);
              }}
            >
              <div className="tl-main" onClick={() => setOpen({ ...open, [i]: !isOpen })}>
                <span className="grip" title="Drag to reorder">
                  ⋮⋮
                </span>
                <div className="lvl">
                  Lv {li.charLevel}
                  {i === 0 && <small>start</small>}
                </div>
                <span className="cls-chip">
                  <Art art={fluffArt(view, 'class', cls)} show={ui.showArt} mono={cls.name[0]} />
                  {cls.name} {li.clsLevel}
                </span>
                <span className="hp">
                  {i === 0 ? hp?.hp : `+${hp?.hp ?? 0}`} <small>{hp?.method === 'max' ? 'max' : hp?.method === 'roll' ? 'rolled' : 'avg'}</small>
                </span>
                <span className="feat">
                  {feats.length ? (
                    <>
                      <b>{feats[0].name}</b>
                      {feats.length > 1 && `, ${feats.slice(1).map((f) => f.name).join(', ')}`}
                    </>
                  ) : (
                    'No new features'
                  )}
                </span>
                {pending ? <span className="tag warn">{pending} to choose</span> : <span className="tag ok">✓</span>}
              </div>
              {isOpen && (
                <div className="tl-detail">
                  <div className="row wrap" style={{ marginBottom: 8 }}>
                    <label className="small muted row" style={{ gap: 6 }}>
                      Class for this level
                      <select className="input" style={{ width: 'auto' }} value={li.cls} onChange={(e) => setChar((c) => setLevelClass(c, i, e.target.value))}>
                        {order.map((r) => (
                          <option key={r} value={r}>
                            {view.findClass(r)?.name ?? r}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="btn xs secondary" disabled={i === 0} onClick={() => setChar((c) => moveLevel(c, i, i - 1))}>
                      ↑ Earlier
                    </button>
                    <button className="btn xs secondary" disabled={i === info.length - 1} onClick={() => setChar((c) => moveLevel(c, i, i + 1))}>
                      ↓ Later
                    </button>
                    {char.settings.hpMethod === 'roll' && i > 0 && (
                      <label className="small muted row" style={{ gap: 6 }}>
                        HP roll (d{cls.hd?.faces})
                        <input
                          className="input hp-input"
                          type="number"
                          min={1}
                          max={cls.hd?.faces}
                          value={char.levels[i].hp ?? ''}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(cls.hd?.faces ?? 12, Number(e.target.value) || 0)) || undefined;
                            setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === i ? { ...l, hp: v } : l)) }));
                          }}
                        />
                        <button className="btn xs" onClick={() => setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === i ? { ...l, hp: rollDice(1, cls.hd?.faces ?? 8)[0] } : l)) }))}>
                          🎲 Roll
                        </button>
                      </label>
                    )}
                  </div>
                  {i === 0 && (
                    <div className="mc-note">
                      Starting class: saving throws in {(cls.proficiency ?? []).map((a: Ability) => ABILITY_NAMES[a]).join(' and ')}; maximum hit points at 1st level.
                    </div>
                  )}
                  {isMcRow && (
                    <div className="mc-note">
                      Multiclass check:{' '}
                      {sheet.analysis.classes.map((c) => {
                        const p = multiclassProblem(c.cls, scores);
                        return (
                          <b key={c.ref} className={p ? 'no' : 'ok'}>
                            {p ? `✗ ${c.cls.name} needs ${p}` : `✓ ${c.cls.name}`}{' '}
                          </b>
                        );
                      })}
                      {mcGained && <> · gains {describeGained(mcGained)}</>}
                    </div>
                  )}
                  {st?.subclassLevel === li.clsLevel && <SubclassChoice classRef={li.cls} onBrowse={() => setSubPicker(li.cls)} />}
                  {rs.map((s) => (
                    <Choice key={s.id} spec={s} />
                  ))}
                  <AppliedList
                    items={sheet.applied.filter((x) => x.from.startsWith(`${cls.name} ${li.clsLevel}:`) || (!!subName && x.from.startsWith(`${subName} ${li.clsLevel}:`)))}
                  />
                  {feats.length > 0 && (
                    <div className="feature-list" style={{ marginTop: 10 }}>
                      {feats.map((f, k) => (
                        <details key={k}>
                          <summary>{f.name}</summary>
                          <div className="entries">
                            <Entries entries={f.entries} view={view} />
                          </div>
                        </details>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className="tl-foot">
          <span className="muted small">
            Total HP <b style={{ color: 'var(--ink)' }}>{sheet.hpMax}</b> · Hit dice {sheet.hitDice}
          </span>
          <div className="spacer" />
          <select
            className="input"
            style={{ width: 'auto' }}
            value=""
            disabled={char.levels.length >= 20}
            onChange={(e) => {
              if (e.target.value === '__new') setPicker(true);
              else if (e.target.value) setChar((c) => ({ ...c, levels: [...c.levels, { cls: e.target.value }] }));
            }}
          >
            <option value="">＋ Add level…</option>
            {order.map((r) => (
              <option key={r} value={r}>
                {view.findClass(r)?.name ?? r}
              </option>
            ))}
            {canMulti && <option value="__new">New class…</option>}
          </select>
        </div>
      </div>

      {order[0] && <ClassDetail refStr={order[0]} />}
      {picker && <ClassPicker onClose={() => setPicker(false)} />}
      {subPicker && <SubclassPicker classRef={subPicker} onClose={() => setSubPicker(null)} />}
    </>
  );
}

function describeGained(g: Any): string {
  const parts: string[] = [];
  const clean = (x: any) => (typeof x === 'string' ? x.replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1') : x?.proficiency ?? '');
  if (g.armor?.length) parts.push(`${g.armor.map(clean).join(', ')} armor`);
  if (g.weapons?.length) parts.push(`${g.weapons.map(clean).join(', ')} weapons`);
  if (g.tools?.length) parts.push(g.tools.map(clean).join(', '));
  if (g.skills?.length) parts.push('a skill');
  return parts.join(', ') || 'no proficiencies';
}

function ClassDetail({ refStr }: { refStr: string }) {
  const { view } = useApp();
  const cls = view.findClass(refStr);
  if (!cls) return null;
  const sp = cls.startingProficiencies ?? {};
  const clean = (x: any) => titleCase((typeof x === 'string' ? x : x?.proficiency ?? '').replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1'));
  return (
    <details className="panel pad" style={{ marginTop: 18 }}>
      <summary style={{ cursor: 'pointer' }}>
        <b style={{ fontFamily: 'var(--font-head)' }}>About the {cls.name}</b> <span className="muted small">({sourceName(view, cls.source)})</span>
      </summary>
      <div className="facts">
        <div className="fact">
          <small>Hit die</small>
          <b>d{cls.hd?.faces}</b>
        </div>
        <div className="fact">
          <small>Saves</small>
          <b>{(cls.proficiency ?? []).map((a: string) => a.toUpperCase()).join(', ')}</b>
        </div>
        <div className="fact">
          <small>Armor</small>
          <b>{(sp.armor ?? []).map(clean).join(', ') || 'None'}</b>
        </div>
        <div className="fact">
          <small>Weapons</small>
          <b>{(sp.weapons ?? []).map(clean).join(', ') || 'None'}</b>
        </div>
      </div>
      <Lore fluff={view.fluffOf('class', cls)} view={view} />
    </details>
  );
}

/** Turns refSubclassFeature entries into the referenced feature's own text (name + entries), recursively. */
function expandSubclassRefs(view: ReturnType<typeof useApp>['view'], entries: any, depth = 0): any {
  if (depth > 4 || !Array.isArray(entries)) return entries;
  return entries.map((e: any) => {
    if (e && typeof e === 'object' && e.type === 'refSubclassFeature') {
      const p = parseSubclassFeatureRef(e.subclassFeature);
      const f = view.data.subclassFeatures.get(subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source));
      return { type: 'entries', name: f?.name ?? p.name, entries: expandSubclassRefs(view, f?.entries ?? [], depth + 1) };
    }
    if (e && typeof e === 'object' && Array.isArray(e.entries)) return { ...e, entries: expandSubclassRefs(view, e.entries, depth + 1) };
    return e;
  });
}

/** Browse a class's subclasses with their full book text, then choose one. */
function SubclassPicker({ classRef, onClose }: { classRef: string; onClose: () => void }) {
  const { view, char, setChar } = useApp();
  const cls = view.findClass(classRef);
  const subs = cls ? view.subclassesOf(cls) : [];
  const current = char.classes.find((p) => p.ref === classRef)?.subclass;
  const [focus, setFocus] = useState<string>(current ?? (subs[0] ? `${subs[0].name}|${subs[0].source}` : ''));
  const [q, setQ] = useState('');
  if (!cls) return null;
  const sub = subs.find((x) => `${x.name}|${x.source}` === focus);
  const lvl = classLevel(char, classRef);
  const shown = subs.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  const choose = (value: string | undefined) => {
    setChar((c) => ({ ...c, classes: c.classes.map((p) => (p.ref === classRef ? { ...p, subclass: value } : p)) }));
    onClose();
  };
  // Header features per level, in order
  const features = (sub?.subclassFeatures ?? []).map((r: string) => {
    const p = parseSubclassFeatureRef(r);
    const f = view.data.subclassFeatures.get(subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source));
    return { level: p.level, name: f?.name ?? p.name, entries: expandSubclassRefs(view, f?.entries ?? []) };
  });
  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel modal sub-modal" role="dialog" aria-label={`Choose ${cls.subclassTitle ?? 'subclass'}`}>
        <div className="modal-head">
          <h2>{cls.subclassTitle ?? 'Subclass'}</h2>
          <span className="muted small">
            {cls.name} · {subs.length} options in your books
          </span>
          <div className="spacer" />
          <button className="btn secondary sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sub-layout">
          <div className="sub-list">
            <input className="input" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search subclasses" />
            {shown.map((x) => {
              const v = `${x.name}|${x.source}`;
              return (
                <button key={v} className={`m-item ${focus === v ? 'on' : ''}`} style={{ gridTemplateColumns: '1fr auto' }} onClick={() => setFocus(v)}>
                  <div>
                    <b>{x.name}</b>
                    {current === v && <span className="xs" style={{ color: 'var(--ok)' }}>✓ your choice</span>}
                  </div>
                  <span className="tag">{sourceAbbr(view, x.source)}</span>
                </button>
              );
            })}
            {!shown.length && <p className="muted small">No subclasses match. Enable more books in Settings.</p>}
          </div>
          <div className="sub-detail">
            {sub ? (
              <>
                <div className="row wrap" style={{ marginBottom: 8 }}>
                  <h2 style={{ fontSize: 26 }}>{sub.name}</h2>
                  <span className="tag acc">{sourceName(view, sub.source)}</span>
                  <div className="spacer" />
                  {current === focus ? (
                    <button className="btn sm secondary" onClick={() => choose(undefined)}>
                      Clear choice
                    </button>
                  ) : (
                    <button className="btn sm" onClick={() => choose(focus)}>
                      Choose {sub.name}
                    </button>
                  )}
                </div>
                <div className="entries">
                  {features.map((f: { level: number; name: string; entries: unknown[] }, i: number) => (
                    <div key={i} className={`sub-feat ${f.level > lvl ? 'later' : ''}`}>
                      <div className="sub-lv">
                        Level {f.level}
                        {f.level > lvl ? ' · later' : ''}
                      </div>
                      <Entries entries={[{ type: 'entries', name: f.name, entries: f.entries }]} view={view} depth={0} />
                    </div>
                  ))}
                  {!features.length && <p className="muted">This subclass has no feature text in the data.</p>}
                </div>
              </>
            ) : (
              <p className="muted">Pick a subclass on the left.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Pick the subclass right on the timeline row where it's gained. */
function SubclassChoice({ classRef, onBrowse }: { classRef: string; onBrowse: () => void }) {
  const { view, char, setChar } = useApp();
  const cls = view.findClass(classRef);
  const current = char.classes.find((p) => p.ref === classRef)?.subclass;
  const [editing, setEditing] = useState(!current);
  if (!cls) return null;
  const subs = view.subclassesOf(cls);
  const title = cls.subclassTitle ?? 'Subclass';
  const chosen = current ? subs.find((x) => `${x.name}|${x.source}` === current) ?? (cls.subclasses ?? []).find((x: Any) => `${x.name}|${x.source}` === current) : undefined;
  const pick = (v: string | undefined) => {
    setChar((c) => ({ ...c, classes: c.classes.map((p) => (p.ref === classRef ? { ...p, subclass: v } : p)) }));
    if (v) setEditing(false);
  };
  if (chosen && !editing)
    return (
      <div className="choice collapsed" data-choice={`subclass:${classRef}`}>
        <div className="q">
          <span>
            ✓ {title}: <span className="val">{chosen.name}</span>
          </span>
          <span className="cnt">
            <button className="link" onClick={() => setEditing(true)}>
              change
            </button>
            {' · '}
            <button className="link" onClick={onBrowse}>
              details
            </button>
          </span>
        </div>
      </div>
    );
  return (
    <div className={`choice ${chosen ? '' : 'need'}`} data-choice={`subclass:${classRef}`}>
      <div className="q">
        Choose your {title}
        <span className={`cnt ${chosen ? 'done' : ''}`}>
          {chosen ? '✓ 1 / 1' : '0 / 1'}
          {' · '}
          <button className="link" onClick={onBrowse}>
            Read about them
          </button>
        </span>
      </div>
      <div className="chips">
        {subs.map((x) => {
          const v = `${x.name}|${x.source}`;
          return (
            <button key={v} className={`chip ${current === v ? 'on' : ''}`} onClick={() => pick(current === v ? undefined : v)}>
              {x.name}
              <small>{sourceAbbr(view, x.source)}</small>
            </button>
          );
        })}
        {!subs.length && <span className="muted small">No {title.toLowerCase()} options in your enabled books.</span>}
      </div>
    </div>
  );
}
