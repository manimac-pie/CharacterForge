/* eslint-disable @typescript-eslint/no-explicit-any */
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { parseClassFeatureRef } from '../../data/loader';
import { ABILITY_NAMES, type Ability, type Any, refOf, rollDice, signed } from '../../data/util';
import { addClass, autoOrder, classLevel, classOrder, levelIndexInfo, moveLevel, removeClass, replaceClass, setClassLevel } from '../../model/levels';
import { multiclassProblem } from '../../rules/analyze';
import { type ClassResource, resourceFor, resourceUnit } from '../../rules/resources';
import { type SpeciesUnlock, speciesUnlocks } from '../../rules/speciesUnlocks';
import type { ChoiceSpec } from '../../rules/types';
import { Art, fluffArt, initials } from '../Art';
import { Choice, ChoiceList } from '../Choice';
import { choiceProgress, shownProgress, shownSpecs } from '../choiceProgress';
import { AppliedList, sourceAbbr, sourceName, useEntityFilter } from './common';
import { SearchHead } from './EntityPicker';
import { useApp } from '../context';
import { Entries, InlineText } from '../Entries';
import { focusChoice } from '../focus';
import { NumberField } from '../NumberField';
import { ClassInfoBody, ClassTraining, Sheet, classFacts, useIsPhone } from './ClassSheet';
import { Pic, SubclassPicker, SubclassSide } from './SubclassPicker';
import { subclassPic } from '../subclassArt';

function isIncomplete(spec: ChoiceSpec, choices: Record<string, string[]>): boolean {
  return !choiceProgress(spec, choices[spec.id] ?? []).done;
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
              <small>
                {sourceAbbr(view, c.source)} · d{c.hd?.faces ?? '?'}
              </small>
              {have ? (
                <div className="req ok">{ref === replace ? 'current class' : `✓ already taken (${classLevel(char, ref)})`}</div>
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
      kind="class"
      art={fluffArt(view, 'class', cls)}
      eyebrow={sourceName(view, cls.source)}
      title={cls.name}
      pos={at >= 0 ? { i: at, n: list.length } : undefined}
      onPrev={at > 0 ? () => setFocus(list[at - 1]) : undefined}
      onNext={at >= 0 && at < list.length - 1 ? () => setFocus(list[at + 1]) : undefined}
      prev={view.findClass(list[at - 1])?.name}
      next={view.findClass(list[at + 1])?.name}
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
      <div className="cp wide of-class">
        <div className="sp-head">
          <div className="cp-top">
            <h1>{replacing && char.classes.length > 1 ? `Choose a class instead of ${replacing.name}` : replacing ? 'Choose your class' : 'Choose your starting class'}</h1>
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
      <div className="panel modal cp wide cp-modal of-class" role="dialog" aria-label={replacing ? `Change ${replacing.name}` : 'Add a class'}>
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
        <div className="sp-head">{search}</div>
        {grid}
        {classSheet}
      </div>
    </div>
  );
}

/** Why another class can't be added: opens under "＋ Add class" when it's greyed out; closes on Escape or a click elsewhere. */
function MultiBlockWhy({ id, lines, scores, onClose }: { id: string; lines: string[]; scores?: boolean; onClose: () => void }) {
  const { goStep } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);
  useLayoutEffect(() => {
    const btn = document.querySelector('[data-why-toggle]');
    const box = ref.current;
    const host = box?.offsetParent;
    if (!btn || !box || !host) return;
    const x = btn.getBoundingClientRect().left - host.getBoundingClientRect().left;
    setLeft(Math.max(0, Math.min(x, host.clientWidth - box.offsetWidth)));
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest('[data-why-toggle]')) onClose();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down);
    };
  }, [onClose]);
  return (
    <div className="why-host">
      <div className="why-pop" id={id} role="dialog" aria-label="Why you can't add a class" ref={ref} style={{ left }}>
        <b>You can't add another class yet</b>
        {scores && <p>To take a level in a new class, your current class and the new one each need 13 or more in their main ability.</p>}
        <ul>
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {scores && (
          <button className="btn sm" onClick={() => goStep('abilities')}>
            Set your scores in Abilities →
          </button>
        )}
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
  const multiBlock = ((): { lines: string[]; scores?: boolean } | null => {
    if (char.levels.length >= 20) return { lines: ['Your character is already level 20, the highest level.'] };
    const scores = scoresOf(sheet);
    const unmet = sheet.analysis.classes.map((c) => ({ name: c.cls.name, problem: multiclassProblem(c.cls, scores) })).filter((c) => c.problem);
    const yours = (need: string) => [...new Set(need.match(/\b(STR|DEX|CON|INT|WIS|CHA)\b/g) ?? [])].map((a) => `${a} ${scores[a.toLowerCase() as Ability]}`).join(', ');
    if (unmet.length) return { scores: true, lines: unmet.map((c) => `${c.name} needs ${c.problem} (you have ${yours(c.problem!)}).`) };
    if (!view.classes.some((c) => !order.includes(refOf(c)) && !multiclassProblem(c, scores)))
      return { scores: true, lines: ['Every other class needs 13 or more in its main ability, and none of yours is high enough for one.'] };
    return null;
  })();
  const [whyOpen, setWhyOpen] = useState(false);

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
      <div className="lv-order">
        <div className="lo-head">
          <h4>Level order</h4>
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
        {order.length > 1 && reorder && <p className="small muted">Use ‹ › (or drag) to change the order you took your levels in. Your 1st level sets saving throws and starting proficiencies.</p>}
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
        <button
          className={`ctab add ${multiBlock ? 'blocked' : ''}`}
          onClick={() => (multiBlock ? setWhyOpen((o) => !o) : setPicker(true))}
          aria-disabled={!!multiBlock || undefined}
          aria-expanded={multiBlock ? whyOpen : undefined}
          aria-controls={multiBlock ? 'multi-why' : undefined}
          data-why-toggle
        >
          ＋ Add class
        </button>
      </div>
      {multiBlock && whyOpen && <MultiBlockWhy id="multi-why" lines={multiBlock.lines} scores={multiBlock.scores} onClose={() => setWhyOpen(false)} />}

      {looseSpecs.length > 0 && (
        <div className="cls-options">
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
function FeatureBlock({ name, entries, specs: all, resource, full, children }: { name: string; entries: any; specs: ChoiceSpec[]; resource?: ClassResource; full?: boolean; children?: ReactNode }) {
  const { view, char } = useApp();
  const list: any[] = Array.isArray(entries) ? entries : entries ? [entries] : [];
  const [lead, rest] = !full && typeof list[0] === 'string' ? [list.slice(0, 1), list.slice(1)] : [list, []];
  const specs = shownSpecs(all);
  const prog = specs.map((s) => shownProgress(s, char.choices));
  const have = prog.reduce((a, p) => a + p.have, 0);
  const need = prog.reduce((a, p) => a + p.need, 0);
  const done = prog.every((p) => p.done);
  // The folded text describes the options (Primal Order: Magician, Warden): keep it open until one is picked.
  const describesOptions = all.some((s) => /:opt\d+$/.test(s.id) && isIncomplete(s, char.choices));
  return (
    <div className="feat">
      <div className="fhead">
        <h4>{name}</h4>
        {specs.length > 0 && (
          <span className={`tag ${done ? 'ok' : 'warn'}`}>
            {done ? '✓ ' : ''}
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
        <details className="more" open={describesOptions}>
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
    .map((x) => subclassPic(view, cls, x))
    .filter((x) => !!x && !x.generic)
    .slice(0, 4);
  // Some subclasses have no picture: one alone would look like the only option.
  const showPics = ui.showArt && pics.length >= (sub ? 1 : 2);
  const go = () => focusChoice(`subclass:${refStr}`);
  return (
    <div className={`ch-sub ${sub ? 'chosen' : due ? 'need' : 'later'}`}>
      {showPics && (
        <div className="sub-art" aria-hidden>
          {pics.map((x, i) => (
            <Pic key={i} pic={x!} />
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
  // The class whose chosen subclass is being changed (the picker is open again).
  const [changing, setChanging] = useState<string>();
  useEffect(() => {
    const onFocus = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id.startsWith('subclass:')) setChanging(id.slice('subclass:'.length));
    };
    window.addEventListener('cf-focus', onFocus);
    return () => window.removeEventListener('cf-focus', onFocus);
  }, []);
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
      <div className="chead">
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
          <section key={k} id={`lv-${refStr}-${k}`} className={`clv ${p ? 'need' : ''}`}>
            <div className="clv-head">
              <i className="d20" aria-hidden="true">
                {k}
              </i>
              <h3>
                {cls.name} {k}
              </h3>
              <span className="muted xs">
                character level {li.charLevel} · HP {idx === 0 ? hp?.hp : `+${hp?.hp ?? 0}`} {hp?.method.startsWith('max') ? 'max' : hp?.method === 'roll' ? 'rolled' : hp?.method === 'manual' ? '' : 'avg'}
              </span>
              <div className="spacer" />
              {p ? <span className="tag warn">{p} to choose</span> : <span className="tag ok" title="Nothing left to choose">✓</span>}
            </div>
            {char.settings.hpMethod === 'manual' && (
              <label className="small muted row" style={{ gap: 6, marginTop: 6 }}>
                Hit points (d{cls.hd?.faces})
                <NumberField
                  className="input hp-input"
                  min={1}
                  max={99}
                  allowEmpty
                  placeholder={String(idx === 0 ? (cls.hd?.faces ?? 8) : Math.floor((cls.hd?.faces ?? 8) / 2) + 1)}
                  value={char.levels[idx].hp}
                  onChange={(v) => setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === idx ? { ...l, hp: v } : l)) }))}
                />
                {sheet.abilities.con.mod !== 0 && <span>{`${signed(sheet.abilities.con.mod)} CON`}</span>}
              </label>
            )}
            {char.settings.hpMethod === 'roll' && idx > 0 && (
              <label className="small muted row" style={{ gap: 6, marginTop: 6 }}>
                HP roll (d{cls.hd?.faces})
                <NumberField
                  className="input hp-input"
                  min={1}
                  max={cls.hd?.faces ?? 12}
                  allowEmpty
                  value={char.levels[idx].hp}
                  onChange={(v) => setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === idx ? { ...l, hp: v } : l)) }))}
                />
                <button className="btn xs" onClick={() => setChar((c) => ({ ...c, levels: c.levels.map((l, j) => (j === idx ? { ...l, hp: rollDice(1, cls.hd?.faces ?? 8)[0] } : l)) }))}>
                  Roll
                </button>
              </label>
            )}
            {idx === 0 && (
              <div className="mc-note">
                Starting class: saving throws in {(cls.proficiency ?? []).map((a: Ability) => ABILITY_NAMES[a]).join(' and ')}
                {char.settings.hpMethod === 'manual' ? '.' : '; maximum hit points at 1st level.'}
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
                // "Natural Explorer or Deft Explorer" goes with the one you have.
                return n && [n, ...n.split(' or ')].find((x) => named.has(x));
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
              // (that feature is replaced by the subclass's own), it stands beside the level's features.
              const subHere = subLevel === k;
              const subHost = subHere && !sub ? shown.find((f) => f.name === subFeatName && f.source === `${cls.name} ${k}`) : undefined;
              const picker = <SubclassPicker key={refStr} classRef={refStr} onDone={() => setChanging(undefined)} />;
              const reopened = subHere && !!sub && changing === refStr;
              const beside = subHere && !!sub && !reopened;
              // While changing, the picker already shows the current subclass's features.
              const blocks = reopened ? shown.filter((f) => f.source !== `${subName} ${k}`) : shown;
              const body = (
                <>
                  {subHere && !subHost && !beside && picker}
                  <div className="cols">
                    {shownSpecs(loose).map((sp) => (
                      <Choice key={sp.id} spec={sp} />
                    ))}
                    {blocks.map((f, j) => (
                      <FeatureBlock
                        key={j}
                        full={beside}
                        name={f.name}
                        entries={f === host ? (f.entries as any[]).filter((e) => typeof e === 'string') : f.entries}
                        specs={rs.filter((sp) => owner(sp) === f.name)}
                        resource={blocks.findIndex((x) => x.name === f.name) === j ? resourceFor(sheet.resources, cls.name, k, f.name) : undefined}
                      >
                        {f === subHost && picker}
                      </FeatureBlock>
                    ))}
                    {fromSpecies.map((u) => (
                      <SpeciesUnlockBlock key={u.trait} unlock={u} />
                    ))}
                  </div>
                  {!shown.length && !rs.length && !fromSpecies.length && <p className="small muted">No new features at this level.</p>}
                </>
              );
              return beside ? (
                <div className="scp-chosen">
                  <SubclassSide classRef={refStr} sub={sub} onChange={() => setChanging(refStr)} />
                  <div className="scp-main">{body}</div>
                </div>
              ) : (
                body
              );
            })()}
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
          <summary>Full Trait</summary>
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
