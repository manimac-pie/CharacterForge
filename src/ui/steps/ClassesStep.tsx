/* eslint-disable @typescript-eslint/no-explicit-any */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { parseClassFeatureRef } from '../../data/loader';
import { ABILITY_NAMES, type Ability, type Any, refOf, rollDice } from '../../data/util';
import { addClass, autoOrder, classLevel, classOrder, levelIndexInfo, moveLevel, removeClass, replaceClass, setClassLevel } from '../../model/levels';
import { multiclassProblem } from '../../rules/analyze';
import { type ClassResource, resourceFor, resourceUnit } from '../../rules/resources';
import { type SpeciesUnlock, speciesUnlocks } from '../../rules/speciesUnlocks';
import type { ChoiceSpec } from '../../rules/types';
import { Art, fluffArt, initials } from '../Art';
import { Choice, ChoiceList } from '../Choice';
import { choiceProgress } from '../choiceProgress';
import { AppliedList, sourceAbbr, sourceName, useEntityFilter } from './common';
import { SearchHead } from './EntityPicker';
import { useApp } from '../context';
import { Entries, InlineText } from '../Entries';
import { focusChoice } from '../focus';
import { ClassInfoBody, ClassTraining, Sheet, SubclassBody, classFacts, subclassParts, useIsPhone } from './ClassSheet';

function isIncomplete(spec: ChoiceSpec, choices: Record<string, string[]>): boolean {
  const vals = (choices[spec.id] ?? []).filter((v) => v && spec.options.some((o) => o.value === v));
  return vals.length < Math.min(spec.count, spec.options.length);
}

function scoresOf(sheet: ReturnType<typeof useApp>['sheet']): Record<Ability, number> {
  return Object.fromEntries(Object.entries(sheet.abilities).map(([k, v]) => [k, v.score])) as Record<Ability, number>;
}

function ClassPicker({ onClose, onAdded, inline, replace }: { onClose?: () => void; onAdded?: (ref: string) => void; inline?: boolean; replace?: string }) {
  const { view, char, setChar, sheet, ui } = useApp();
  const scores = scoresOf(sheet);
  const isMulti = replace ? char.classes.length > 1 : char.levels.length > 0;
  const current = char.classes.map((c) => c.ref);
  const replacing = replace ? view.findClass(replace) : undefined;
  const [focus, setFocus] = useState<string | undefined>(() => replace ?? view.classes.map(refOf).find((r) => !current.includes(r)));
  const cls = focus ? view.findClass(focus) : undefined;
  const f = useEntityFilter(view.classes);
  const search = <SearchHead f={f} total={view.classes.length} noun="classes" />;

  const phone = useIsPhone();
  const [sheetOpen, setSheetOpen] = useState(false);
  const show = (ref: string) => {
    setFocus(ref);
    setSheetOpen(true);
  };
  const choose = (ref: string) => {
    setChar((c) => (replace ? replaceClass(c, replace, ref) : addClass(c, ref)));
    onAdded?.(ref);
    onClose?.();
  };

  const grid = (
    <div className="class-grid">
      {f.filtered.map((c) => {
        const ref = refOf(c);
        const have = current.includes(ref);
        const problem = isMulti ? multiclassProblem(c, scores) : null;
        return (
          <button key={ref} className={`pick ${have ? 'have' : ''} ${problem ? 'no' : ''} ${focus === ref ? 'on' : ''}`} aria-pressed={focus === ref} onClick={() => show(ref)}>
            <Art art={fluffArt(view, 'class', c)} show={ui.showArt} mono={initials(c.name)} />
            <div className="b">
              <b>{c.name}</b>
              <div className="xs muted">
                {sourceAbbr(view, c.source)} · d{c.hd?.faces ?? '?'}
              </div>
              {have ? (
                <div className="req ok">{ref === replace ? '● current class' : `✓ already taken (${classLevel(char, ref)})`}</div>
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
      {!f.filtered.length && (
          <p className="muted small" style={{ gridColumn: '1 / -1' }}>
            Nothing matches. Enable more books in Settings.
          </p>
        )}
    </div>
  );

  const have = !!focus && current.includes(focus);
  const problem = cls && isMulti && !have ? multiclassProblem(cls, scores) : null;
  const button = cls && (
    <button className="btn" disabled={have || !!problem || (!replace && char.levels.length >= 20)} onClick={() => choose(focus!)}>
      {focus === replace ? `Your current class` : have ? `${cls.name} already taken` : replace ? `Switch to ${cls.name}` : isMulti ? `Add ${cls.name}` : `Choose ${cls.name}`}
    </button>
  );
  const warn = problem && <div className="warnbox">Multiclassing into {cls!.name} needs {problem}.</div>;
  const list = f.filtered.map(refOf);
  const at = focus ? list.indexOf(focus) : -1;
  // Click a class to read it: a popup on laptops/PCs, a slide-up sheet on phones.
  const classSheet = sheetOpen && cls && (
    <Sheet
      popup={!phone}
      art={fluffArt(view, 'class', cls)}
      eyebrow={sourceName(view, cls.source)}
      title={cls.name}
      pos={at >= 0 ? { i: at, n: list.length } : undefined}
      onPrev={at > 0 ? () => setFocus(list[at - 1]) : undefined}
      onNext={at >= 0 && at < list.length - 1 ? () => setFocus(list[at + 1]) : undefined}
      onClose={() => setSheetOpen(false)}
      footer={
        phone ? (
          <>
            <div className="mini">
              <b>{cls.name}</b>
              d{cls.hd?.faces} · {classFacts(view, cls).primary}
            </div>
            {button}
          </>
        ) : (
          button
        )
      }
    >
      {warn}
      <ClassInfoBody cls={cls} />
    </Sheet>
  );

  if (inline)
    return (
      <div className="panel cp wide">
        <div className="pad" style={{ paddingBottom: 0 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <h3>{replacing && char.classes.length > 1 ? `Choose a class instead of ${replacing.name}` : replacing ? 'Choose your class' : 'Choose your starting class'}</h3>
            <div className="spacer" />
            {replacing && (
              <button className="btn secondary sm" onClick={onClose}>
                Keep {replacing.name}
              </button>
            )}
          </div>
          {replacing && (
            <p className="small muted">Picking another class keeps your {replacing.name} levels where they are; its subclass and the choices you made for it are cleared.</p>
          )}
          {search}
        </div>
        {grid}
        {classSheet}
      </div>
    );

  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="panel modal cp wide cp-modal" role="dialog" aria-label={replacing ? `Change ${replacing.name}` : 'Add a class'}>
        <div className="modal-head">
          <h2>{replacing ? `Change ${replacing.name}` : 'Add a class'}</h2>
          <span className="muted small">
            {replacing
              ? `Your ${replacing.name} levels stay where they are in your level order. Its subclass and the choices you made for it are cleared.`
              : 'Multiclassing needs 13+ in the main ability of your current classes and the new one.'}
          </span>
          <div className="spacer" />
          <button className="btn secondary sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="pad sp-head" style={{ paddingTop: 0, paddingBottom: 0 }}>
          {search}
        </div>
        {grid}
        {classSheet}
      </div>
    </div>
  );
}

export function ClassesStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [picker, setPicker] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [tab, setTab] = useState<string | undefined>();
  const [reorder, setReorder] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const specs = sheet.analysis.specs.filter((s) => s.step === 'class');
  const order = classOrder(char);
  const info = levelIndexInfo(char);
  const active = tab && order.includes(tab) ? tab : order[0];

  // Feat / optional-feature progressions (Fighting Style, Invocations, Maneuvers…) belong to the level they're first gained.
  const progressionLevel = (specId: string): { ref: string; lvl: number } | undefined => {
    const m = /^cls:(.+?):(fp|of):(sub:)?(.+?)(>|$)/.exec(specId);
    if (!m) return undefined;
    const st = sheet.analysis.classes.find((c) => c.ref === m[1]);
    if (!st) return undefined;
    // The progression is the class's or its subclass's (Battle Master's Maneuvers has no "sub:" in its id).
    const owners = m[3] ? [st.sub] : [st.cls, st.sub];
    const prog = owners
      .flatMap((o) => ((m[2] === 'fp' ? o?.featProgression : o?.optionalfeatureProgression) ?? []) as Any[])
      .find((p) => p.name === m[4])?.progression;
    for (let l = 1; l <= st.level; l++) {
      const v = Array.isArray(prog) ? prog[l - 1] : Object.entries(prog ?? {}).filter(([k]) => Number(k) <= l).length;
      if (v) return { ref: m[1], lvl: l };
    }
    return undefined;
  };
  // Starting / multiclass proficiency picks (cls:<ref>:start:…, cls:<ref>:mc:…) live in that class's level-1 section.
  const startOf = (s: ChoiceSpec) => /^cls:(.+?):(start|mc):/.exec(s.id)?.[1];
  const levelSpecs = (ref: string, lvl: number) =>
    specs.filter((s) => {
      if (s.id.startsWith(`cls:${ref}:L${lvl}:`)) return true;
      if (lvl === 1 && startOf(s) === ref) return true;
      const p = progressionLevel(s.id);
      return p?.ref === ref && p.lvl === lvl;
    });
  const looseSpecs = specs.filter((s) => !/^cls:.+:L\d+:/.test(s.id) && !progressionLevel(s.id) && !(startOf(s) && order.includes(startOf(s)!)));
  const needsSub = (ref: string) => {
    const st = sheet.analysis.classes.find((c) => c.ref === ref);
    return !!st?.subclassLevel && st.level >= st.subclassLevel && !char.classes.find((p) => p.ref === ref)?.subclass;
  };
  const pendingAt = (ref: string, lvl: number) => {
    const st = sheet.analysis.classes.find((c) => c.ref === ref);
    return levelSpecs(ref, lvl).filter((s) => isIncomplete(s, char.choices)).length + (st?.subclassLevel === lvl && needsSub(ref) ? 1 : 0);
  };
  const pendingClass = (ref: string) => Array.from({ length: classLevel(char, ref) }, (_, k) => pendingAt(ref, k + 1)).reduce((a, b) => a + b, 0);
  // Why another class can't be added: your current classes and at least one new one must meet their multiclass requirements.
  const multiBlock = (() => {
    if (char.levels.length >= 20) return 'You are at character level 20.';
    const scores = scoresOf(sheet);
    const unmet = sheet.analysis.classes.map((c) => ({ name: c.cls.name, problem: multiclassProblem(c.cls, scores) })).filter((c) => c.problem);
    if (unmet.length) return `To multiclass, ${unmet.map((c) => `${c.name} needs ${c.problem}`).join('; ')}. Set your scores in Abilities.`;
    if (!view.classes.some((c) => !order.includes(refOf(c)) && !multiclassProblem(c, scores))) return "To multiclass, you need 13+ in another class's main ability. Set your scores in Abilities.";
    return null;
  })();

  const goTo = (ref: string, lvl?: number) => {
    setTab(ref);
    if (lvl) setTimeout(() => document.getElementById(`lv-${ref}-${lvl}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  // A to-do jump switches to the class that owns the choice first.
  useEffect(() => {
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id.startsWith('subclass:')) return setTab(id.slice('subclass:'.length));
      for (const li of info) if (levelSpecs(li.cls, li.clsLevel).some((sp) => sp.id === id)) return setTab(li.cls);
    };
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  });

  if (!char.levels.length) return <ClassPicker inline />;
  if (replacing && order.includes(replacing))
    return (
      <ClassPicker
        inline
        replace={replacing}
        onClose={() => setReplacing(null)}
        onAdded={(ref) => {
          setTab(ref);
          setReplacing(null);
        }}
      />
    );

  return (
    <>
      <button className="backlink" onClick={() => active && setReplacing(active)}>
        ‹ Back to choose class{order.length > 1 ? ` (${view.findClass(active)?.name ?? ''})` : ''}
      </button>
      <div className="panel lv-order">
        <div className="lo-head">
          <b>Level order</b>
          <span className="muted small">
            Character level {char.levels.length} · Proficiency +{sheet.profBonus} · HP {sheet.hpMax} ({sheet.hitDice})
          </span>
          <div className="spacer" />
          {order.length > 1 && (
            <>
              <button className="link" onClick={() => setChar(autoOrder)}>
                Auto-order
              </button>
              <button className={`btn xs ${reorder ? '' : 'secondary'}`} onClick={() => setReorder(!reorder)} aria-pressed={reorder}>
                {reorder ? 'Done' : 'Reorder'}
              </button>
            </>
          )}
        </div>
        {order.length > 1 && reorder && <p className="xs muted" style={{ margin: '0 0 6px' }}>Use ‹ › (or drag) to change the order you took your levels in. Your 1st level sets saving throws and starting proficiencies.</p>}
        <div className="lo-chips">
          {info.map((li, i) => {
            const cls = view.findClass(li.cls);
            const p = pendingAt(li.cls, li.clsLevel);
            return (
              <div
                key={i}
                className={`ochip ${p ? 'w' : ''} ${li.cls === active ? 'cur' : ''} ${dragOver === i ? 'over' : ''}`}
                draggable={order.length > 1}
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
                {reorder && (
                  <button className="mv" disabled={i === 0} onClick={() => setChar((c) => moveLevel(c, i, i - 1))} aria-label={`Move ${cls?.name} ${li.clsLevel} earlier`}>
                    ‹
                  </button>
                )}
                <button className="go" onClick={() => goTo(li.cls, li.clsLevel)} title={p ? `${p} to choose` : undefined}>
                  <span className="n">{li.charLevel}</span>
                  {cls?.name ?? li.cls} {li.clsLevel}
                </button>
                {reorder && (
                  <button className="mv" disabled={i === info.length - 1} onClick={() => setChar((c) => moveLevel(c, i, i + 1))} aria-label={`Move ${cls?.name} ${li.clsLevel} later`}>
                    ›
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="ctabs" role="tablist">
        {order.map((ref) => {
          const cls = view.findClass(ref);
          const p = pendingClass(ref);
          return (
            <button key={ref} role="tab" aria-selected={ref === active} className={`ctab ${ref === active ? 'on' : ''}`} onClick={() => setTab(ref)}>
              <Art art={fluffArt(view, 'class', cls)} show={ui.showArt} mono={cls?.name?.[0] ?? '?'} />
              <span>
                {cls?.name ?? ref} <b>{classLevel(char, ref)}</b>
              </span>
              {p > 0 && <span className="tag warn">{p}</span>}
            </button>
          );
        })}
        <button className="ctab add" onClick={() => setPicker(true)} disabled={!!multiBlock} aria-describedby={multiBlock ? 'multi-block' : undefined}>
          ＋ Add class
        </button>
      </div>
      {multiBlock && (
        <p id="multi-block" className="xs muted" style={{ margin: '8px 0 0' }}>
          {multiBlock}
        </p>
      )}

      {looseSpecs.length > 0 && (
        <div className="panel pad" style={{ margin: '14px 0' }}>
          <h3>Class options</h3>
          <ChoiceList specs={looseSpecs} />
        </div>
      )}

      {active && (
        <ClassPane key={active} refStr={active} levelSpecs={levelSpecs} pendingAt={pendingAt} multi={order.length > 1} />
      )}
      {picker && <ClassPicker onClose={() => setPicker(false)} onAdded={(ref) => setTab(ref)} />}
    </>
  );
}

/** The feature a choice belongs to: "cls:<ref>:L3:Weapon Mastery:…" → Weapon Mastery; "cls:<ref>:of:Eldritch Invocations" → Eldritch Invocations. */
function choiceFeature(specId: string): string | undefined {
  return /^cls:.+?:(?:L\d+|fp|of):(?:sub:)?([^:>]+)/.exec(specId)?.[1];
}

/** A feature that is only the list of options for a choice (e.g. "Eldritch Invocation Options"): the picker shows them instead. */
function isOptionList(entries: any): boolean {
  let refs = false;
  let other = false;
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === 'refOptionalfeature') refs = true;
    else if (n.type === 'table' || n.type === 'list') other = true;
    if (n.entries) walk(n.entries);
  };
  walk(entries);
  return refs && !other;
}

/** A level's feature: title, the book's first paragraph, the rest folded under "More", then its choices. */
function FeatureBlock({ name, entries, specs, resource, children }: { name: string; entries: any; specs: ChoiceSpec[]; resource?: ClassResource; children?: ReactNode }) {
  const { view, char } = useApp();
  const list: any[] = Array.isArray(entries) ? entries : entries ? [entries] : [];
  const [lead, rest] = typeof list[0] === 'string' ? [list.slice(0, 1), list.slice(1)] : [list, []];
  const prog = specs.map((s) => choiceProgress(s, char.choices[s.id] ?? []));
  const have = prog.reduce((a, p) => a + p.have, 0);
  const need = prog.reduce((a, p) => a + p.need, 0);
  return (
    <div className="feat">
      <div className="fhead">
        <h4>{name}</h4>
        {specs.length > 0 && (
          <span className={`tag ${have >= need ? 'ok' : 'warn'}`}>
            {have >= need ? '✓ ' : ''}
            {have} / {need}
          </span>
        )}
      </div>
      {lead.length > 0 && (
        <div className="entries">
          <Entries entries={lead} view={view} optionTables />
        </div>
      )}
      {resource && <FeatureAmount r={resource} />}
      {rest.length > 0 && (
        <details className="more">
          <summary>More</summary>
          <div className="entries">
            <Entries entries={rest} view={view} optionTables />
          </div>
        </details>
      )}
      {specs.map((s) => (
        <Choice key={s.id} spec={s} embedded />
      ))}
      {children}
    </div>
  );
}

/** How much of a limited-use feature the character has now, when it comes back, and when it next goes up. */
function FeatureAmount({ r }: { r: ClassResource }) {
  const facts = [
    r.note,
    ...(r.count === undefined ? [] : r.recovery.split('; ')),
    r.next && `${r.next.count ?? 'Unlimited'} at ${r.cls} ${r.next.level}`,
  ].filter(Boolean);
  return (
    <div className="amount">
      <div className="subq">
        At {r.cls} {r.level}
      </div>
      <div className="amount-line">
        <b>{r.count ?? 'Unlimited'}</b>
        {r.count !== undefined && <span>{resourceUnit(r)}</span>}
        {r.unit === 'uses' && !!r.count && (
          <span className="dots" aria-hidden>
            {Array.from({ length: r.count }, (_, i) => (
              <i key={i} />
            ))}
          </span>
        )}
        <span className="amount-more">{facts.join(' · ')}</span>
      </div>
    </div>
  );
}

/** The class card's subclass line: the options' art fading in from the right, and what to do about it. */
function SubclassBanner({ cls, refStr, sub, due, subLevel }: { cls: Any; refStr: string; sub?: Any; due: boolean; subLevel: number }) {
  const { view, ui } = useApp();
  const title = cls.subclassTitle ?? 'Subclass';
  const subs = view.subclassesOf(cls);
  const names = subs.slice(0, 4).map((x) => x.shortName ?? x.name);
  if (subs.length > 4) names.push(`${subs.length - 4} more`);
  const pics = (sub ? [sub] : subs)
    .map((x) => fluffArt(view, 'subclass', x))
    .filter((x) => !!x)
    .slice(0, 4);
  // Most 2014 subclasses have no picture: one alone would look like the only option.
  const showPics = ui.showArt && pics.length >= (sub ? 1 : 2);
  const go = () => focusChoice(`subclass:${refStr}`);
  return (
    <div className={`ch-sub ${sub ? 'chosen' : due ? 'need' : 'later'}`}>
      {showPics && (
        <div className="sub-art" aria-hidden>
          {pics.map((x) => (
            <Art key={x.url} art={x} show />
          ))}
        </div>
      )}
      <div className="t">
        <div className="top">
          <b>
            {!sub && due && <span className="lead-in">Choose your </span>}
            {sub ? sub.name : title}
          </b>
          {(sub || due) && (
            <button className="link small" onClick={go}>
              {sub ? 'change' : 'choose ↓'}
            </button>
          )}
        </div>
        <span className="small">{sub ? `${title} · chosen at ${cls.name} ${subLevel}` : [...(due ? [] : [`At ${cls.name} ${subLevel}`]), ...names].join(' · ')}</span>
      </div>
    </div>
  );
}

/** One class: header (levels, subclass reader) and a section per class level with its choices and features. */
function ClassPane({
  refStr,
  levelSpecs,
  pendingAt,
  multi,
}: {
  refStr: string;
  levelSpecs: (ref: string, lvl: number) => ChoiceSpec[];
  pendingAt: (ref: string, lvl: number) => number;
  multi: boolean;
}) {
  const { view, char, setChar, sheet, ui } = useApp();
  const cls = view.findClass(refStr);
  const st = sheet.analysis.classes.find((c) => c.ref === refStr);
  const info = levelIndexInfo(char);
  const scores = scoresOf(sheet);
  // Species traits that unlock at a character level show in whichever class level reaches it.
  const unlocks = useMemo(() => speciesUnlocks(view, char), [view, char]);
  if (!cls) return null;
  const lvl = classLevel(char, refStr);
  const problem = multi ? multiclassProblem(cls, scores) : null;
  const sub = st?.sub;
  const subName = sub ? sub.shortName ?? sub.name : undefined;
  const subLevel = st?.subclassLevel;
  const mcGained = cls.multiclassing?.proficienciesGained;
  // The class feature that grants the subclass ("Rogue Subclass", "Roguish Archetype"); the picker sits inside it.
  const subFeatRef = (cls.classFeatures ?? []).find((f: Any) => typeof f === 'object' && f.gainSubclassFeature);
  const subFeatName = subFeatRef ? parseClassFeatureRef(subFeatRef.classFeature).name : undefined;
  const facts = classFacts(view, cls);

  return (
    <div className="cpane">
      <div className="panel chead">
        <div className="ch-col">
          {ui.showArt && <Art className="ch-art" art={fluffArt(view, 'class', cls)} show mono={initials(cls.name)} />}
          <div className="ch-lvl">
            <b>Levels</b>
            <div className="lvl-stepper">
              <button onClick={() => setChar((c) => setClassLevel(c, refStr, lvl - 1))} disabled={lvl <= 1} aria-label={`Lower ${cls.name} level`}>
                −
              </button>
              <span>{lvl}</span>
              <button onClick={() => setChar((c) => setClassLevel(c, refStr, lvl + 1))} disabled={char.levels.length >= 20} aria-label={`Raise ${cls.name} level`}>
                +
              </button>
            </div>
          </div>
        </div>
        <div className="ch-main">
          <div className="eyebrow">{sourceName(view, cls.source)}</div>
          <h2>{cls.name}</h2>
          <div className="ch-facts">
            <span>
              <b>d{facts.hd}</b> hit die
            </span>
            {facts.primary && (
              <span>
                <b>{ABILITY_NAMES[facts.primary.toLowerCase() as Ability] ?? facts.primary.replace(/\//g, ' or ')}</b> main ability
              </span>
            )}
            <span>
              Saves <b>{facts.saves.split(' · ').join(', ')}</b>
            </span>
          </div>
          {multi && (
            <div className="ch-mc">
              {problem ? <span className="tag warn">✗ multiclass needs {problem}</span> : <span className="tag ok">✓ multiclass</span>}
              <button className="link small" onClick={() => setChar((c) => removeClass(c, refStr))}>
                Remove {cls.name}
              </button>
            </div>
          )}
          {facts.lore && <p className="lead">{facts.lore}</p>}
          <ClassTraining cls={cls} />
          {subLevel && <SubclassBanner cls={cls} refStr={refStr} sub={sub} due={lvl >= subLevel} subLevel={subLevel} />}
        </div>
      </div>

      {Array.from({ length: lvl }, (_, k) => k + 1).map((k) => {
        const idx = info.findIndex((li) => li.cls === refStr && li.clsLevel === k);
        const li = info[idx];
        if (!li) return null;
        const hp = sheet.hpPerLevel[idx];
        const feats = sheet.features.filter((f) => f.level === k && (f.source === `${cls.name} ${k}` || (subName && f.source === `${subName} ${k}`)));
        const rs = levelSpecs(refStr, k);
        const p = pendingAt(refStr, k);
        const isMcRow = idx > 0 && k === 1;
        const fromSpecies = unlocks.filter((u) => u.level === li.charLevel);
        return (
          <section key={k} id={`lv-${refStr}-${k}`} className={`panel clv ${p ? 'need' : ''}`}>
            <div className="clv-head">
              <h3>
                {cls.name} {k}
              </h3>
              <span className="muted xs">
                character level {li.charLevel} · HP {idx === 0 ? hp?.hp : `+${hp?.hp ?? 0}`} {hp?.method === 'max' ? 'max' : hp?.method === 'roll' ? 'rolled' : 'avg'}
              </span>
              <div className="spacer" />
              {p ? <span className="tag warn">{p} to choose</span> : <span className="tag ok">✓</span>}
            </div>
            {char.settings.hpMethod === 'roll' && idx > 0 && (
              <label className="small muted row" style={{ gap: 6, marginTop: 6 }}>
                HP roll (d{cls.hd?.faces})
                <input
                  className="input hp-input"
                  type="number"
                  min={1}
                  max={cls.hd?.faces}
                  value={char.levels[idx].hp ?? ''}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(cls.hd?.faces ?? 12, Number(e.target.value) || 0)) || undefined;
                    setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === idx ? { ...l, hp: v } : l)) }));
                  }}
                />
                <button className="btn xs" onClick={() => setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === idx ? { ...l, hp: rollDice(1, cls.hd?.faces ?? 8)[0] } : l)) }))}>
                  🎲 Roll
                </button>
              </label>
            )}
            {idx === 0 && (
              <div className="mc-note">
                Starting class: saving throws in {(cls.proficiency ?? []).map((a: Ability) => ABILITY_NAMES[a]).join(' and ')}; maximum hit points at 1st level.
              </div>
            )}
            {isMcRow && (
              <div className="mc-note">
                Multiclass check:{' '}
                {sheet.analysis.classes.map((c) => {
                  const pr = multiclassProblem(c.cls, scores);
                  return (
                    <b key={c.ref} className={pr ? 'no' : 'ok'}>
                      {pr ? `✗ ${c.cls.name} needs ${pr}` : `✓ ${c.cls.name}`}{' '}
                    </b>
                  );
                })}
                {mcGained && <> · gains {describeGained(mcGained)}</>}
              </div>
            )}
            {(() => {
              // Each choice sits under the feature it belongs to; the rest (e.g. starting skills) come first.
              const named = new Set(feats.map((f) => f.name));
              const byName = (sp: ChoiceSpec) => {
                const n = choiceFeature(sp.id);
                return n && named.has(n) ? n : undefined;
              };
              // A picked option's own entry ("Divine Order: Protector") shows inside its choice instead.
              const own = feats.filter((f) => ![...named].some((n) => f.name.startsWith(`${n}: `)));
              // A bare option list ("Maneuver Options") hosts an option choice that has no feature of its own; otherwise it's hidden.
              const unhomed = rs.filter((sp) => sp.kind === 'optfeature' && !byName(sp));
              const lists = own.filter((f) => isOptionList(f.entries));
              const host = unhomed.length ? lists[0] : undefined;
              const shown = own.filter((f) => !isOptionList(f.entries) || f === host);
              const owner = (sp: ChoiceSpec) => byName(sp) ?? (host && unhomed.includes(sp) ? host.name : undefined);
              const loose = rs.filter((sp) => !owner(sp) || !shown.some((f) => f.name === owner(sp)));
              // Before a subclass is picked, the picker goes inside the feature that grants it; once picked
              // (that feature is replaced by the subclass's own), its summary leads the level.
              const subHere = subLevel === k;
              const subHost = subHere && !sub ? shown.find((f) => f.name === subFeatName && f.source === `${cls.name} ${k}`) : undefined;
              return (
                <>
                  {subHere && !subHost && <SubclassReader classRef={refStr} />}
                  {loose.map((sp) => (
                    <Choice key={sp.id} spec={sp} />
                  ))}
                  {shown.map((f, j) => (
                    <FeatureBlock
                      key={j}
                      name={f.name}
                      entries={f === host ? (f.entries as any[]).filter((e) => typeof e === 'string') : f.entries}
                      specs={rs.filter((sp) => owner(sp) === f.name)}
                      resource={shown.findIndex((x) => x.name === f.name) === j ? resourceFor(sheet.resources, cls.name, k, f.name) : undefined}
                    >
                      {f === subHost && <SubclassReader classRef={refStr} />}
                    </FeatureBlock>
                  ))}
                  {!shown.length && !rs.length && !fromSpecies.length && <p className="xs muted" style={{ margin: '6px 0 0' }}>No new features at this level.</p>}
                </>
              );
            })()}
            {fromSpecies.map((u) => (
              <SpeciesUnlockBlock key={u.trait} unlock={u} />
            ))}
            <AppliedList items={sheet.applied.filter((x) => x.from.startsWith(`${cls.name} ${k}:`) || (!!subName && x.from.startsWith(`${subName} ${k}:`)))} />
          </section>
        );
      })}
    </div>
  );
}

/** A species trait that unlocks at this character level: its spells (from the data) or the book's sentence, then the full trait text. */
function SpeciesUnlockBlock({ unlock: u }: { unlock: SpeciesUnlock }) {
  const { view, char } = useApp();
  const speciesName = view.findRace(char.species)?.name ?? 'Species';
  const showSentence = !!u.sentence && (!u.spells.length || u.spells.some((s) => !s.how));
  return (
    <div className="feat sp-unlock">
      <div className="fhead">
        <h4>{u.trait}</h4>
        <span className="tag sp">From your species · {speciesName}</span>
      </div>
      {u.spells.length > 0 && (
        <ul className="unlock-spells">
          {u.spells.map((sp) => (
            <li key={sp.tag}>
              <InlineText text={sp.tag} view={view} />
              {sp.how && <span className="muted"> · {sp.how}</span>}
            </li>
          ))}
        </ul>
      )}
      {showSentence && <p className="unlock-sentence">{u.sentence}</p>}
      {u.entries.length > 0 && (
        <details className="more">
          <summary>Book text</summary>
          <div className="entries">
            <Entries entries={u.entries} view={view} optionTables />
          </div>
        </details>
      )}
    </div>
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

/** The subclass choice: cards to compare, an inline reader with every feature by level, and a short summary once chosen. */
function SubclassReader({ classRef }: { classRef: string }) {
  const { view, char, setChar } = useApp();
  const cls = view.findClass(classRef);
  const current = char.classes.find((p) => p.ref === classRef)?.subclass;
  const [mode, setMode] = useState<'browse' | 'read' | 'done'>(current ? 'done' : 'browse');
  const [focus, setFocus] = useState<string>(current ?? '');
  const [q, setQ] = useState('');
  const phone = useIsPhone();
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    const onFocus = (e: Event) => (e as CustomEvent<string>).detail === `subclass:${classRef}` && setMode('browse');
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, [classRef]);
  if (!cls) return null;
  const subs = view.subclassesOf(cls);
  const lvl = classLevel(char, classRef);
  const title = cls.subclassTitle ?? 'Subclass';
  const key = (x: Any) => `${x.name}|${x.source}`;
  const chosen = current ? subs.find((x) => key(x) === current) ?? (cls.subclasses ?? []).find((x: Any) => key(x) === current) : undefined;
  const choose = (v: string | undefined) => {
    setChar((c) => ({ ...c, classes: c.classes.map((p) => (p.ref === classRef ? { ...p, subclass: v } : p)) }));
    setMode(v ? 'done' : 'browse');
    setSheetOpen(false);
  };
  const open = (v: string) => {
    setFocus(v);
    if (phone) setSheetOpen(true);
  };
  const keys = subs.map(key);
  const fi = keys.indexOf(focus);
  const fsub = subs[fi];
  const subSheet = phone && sheetOpen && fsub && (
    <Sheet
      art={fluffArt(view, 'class', cls)}
      dim
      eyebrow={`${title} · ${sourceAbbr(view, fsub.source)}`}
      title={fsub.name}
      tagline={subclassParts(view, fsub).tagline}
      pos={{ i: fi, n: keys.length }}
      onPrev={fi > 0 ? () => setFocus(keys[fi - 1]) : undefined}
      onNext={fi < keys.length - 1 ? () => setFocus(keys[fi + 1]) : undefined}
      onClose={() => setSheetOpen(false)}
      footer={
        <>
          <div className="mini">
            <b>{fsub.name}</b>
            {cls.name} {lvl}
          </div>
          {current === focus ? (
            <button className="btn chosen" onClick={() => choose(undefined)}>
              ✓ Chosen · clear
            </button>
          ) : (
            <button className="btn" onClick={() => choose(focus)}>
              Choose {fsub.name}
            </button>
          )}
        </>
      }
    >
      <SubclassBody sub={fsub} className={cls.name} level={lvl} />
    </Sheet>
  );

  if (chosen && mode === 'done') {
    const { tagline, named } = subclassParts(view, chosen);
    const now = named.filter((f: { level: number }) => f.level <= lvl);
    const next = named.find((f: { level: number }) => f.level > lvl);
    return (
      <div className="sc done" data-choice={`subclass:${classRef}`}>
        <div className="sc-done">
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="tag ok">✓ {title}</span>
            <span className="nm">{chosen.name}</span>
            {tagline && <i className="muted small">{tagline}</i>}
          </div>
          {now.length > 0 && (
            <div className="ln">
              Now: <b>{now.map((f: { name: string }) => f.name).join(', ')}</b>
            </div>
          )}
          {next && (
            <div className="ln">
              Next: <b>{next.name}</b> at {cls.name} {next.level}
            </div>
          )}
          <div className="act">
            <button
              className="btn secondary xs"
              onClick={() => {
                if (phone) open(current!);
                else {
                  setFocus(current!);
                  setMode('read');
                }
              }}
            >
              Read {chosen.name}
            </button>
            <button
              className="btn secondary xs"
              onClick={() => {
                setFocus(current!);
                setMode('browse');
              }}
            >
              Compare / change
            </button>
          </div>
        </div>
        {subSheet}
      </div>
    );
  }

  const browsing = mode !== 'read';
  const shown = subs.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  const sub = subs.find((x) => key(x) === focus);
  const parts = sub && subclassParts(view, sub);
  return (
    <div className={`sc ${chosen ? '' : 'need'}`} data-choice={`subclass:${classRef}`}>
      <div className="sc-head">
        <span className="t">{chosen ? title : `Choose your ${title}`}</span>
        {browsing && <span className="muted xs">{subs.length} in your books</span>}
        <div className="spacer" />
        {chosen ? (
          <button className="btn secondary xs" onClick={() => setMode('done')}>
            Done
          </button>
        ) : (
          <span className="muted small">0 / 1</span>
        )}
      </div>
      {browsing && (
        <>
          {subs.length > 8 && (
            <div style={{ padding: '0 14px 8px' }}>
              <input className="input" placeholder={`Search ${subs.length} options…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search subclasses" />
            </div>
          )}
          <div className="sc-cards">
            {shown.map((x) => {
              const v = key(x);
              const tl = subclassParts(view, x).tagline;
              return (
                <button key={v} className={`sc-card ${focus === v && !phone ? 'focus' : ''}`} onClick={() => (phone ? open(v) : setFocus(focus === v ? '' : v))} aria-expanded={focus === v}>
                  <b>{x.name}</b>
                  {tl && <i>{tl}</i>}
                  {current === v ? <span className="ck">✓ your choice</span> : <span className="xs muted">{sourceAbbr(view, x.source)}</span>}
                </button>
              );
            })}
            {!shown.length && <p className="muted small">No {title.toLowerCase()} options match. Enable more books in Settings.</p>}
          </div>
        </>
      )}
      {sub && parts && !phone ? (
        <div className="sc-read">
          <div className="sc-read-head">
            <h3>{sub.name}</h3>
            {parts.tagline && <i className="muted small">{parts.tagline}</i>}
            <span className="tag">{sourceName(view, sub.source)}</span>
            <div className="spacer" />
            {current === focus ? (
              <button className="btn secondary sm" onClick={() => choose(undefined)}>
                Clear choice
              </button>
            ) : (
              <button className="btn sm" onClick={() => choose(focus)}>
                Choose {sub.name}
              </button>
            )}
          </div>
          <div className="sc-read-body sh-content">
            <SubclassBody sub={sub} className={cls.name} level={lvl} />
          </div>
        </div>
      ) : null}
      {subSheet}
    </div>
  );
}
