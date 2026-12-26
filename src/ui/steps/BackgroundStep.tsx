import { Fragment, type ReactNode, useState } from 'react';
import { stripTags } from '../../data/tags';
import { type Any, titleCase } from '../../data/util';
import type { ChoiceSpec } from '../../rules/types';
import { fluffArt } from '../Art';
import { Choice, ChoiceList } from '../Choice';
import { isTabbed, shownSpecs } from '../choiceProgress';
import { useApp } from '../context';
import { Chosen } from '../Chosen';
import { Entries, InlineText, Lore } from '../Entries';
import { firstPara } from './ClassSheet';
import { EntityPicker } from './EntityPicker';
import { sourceName } from './common';

/** The skills a background always gives, e.g. "Insight, Religion". */
const skillsOf = (b: Any) =>
  Object.keys(b.skillProficiencies?.[0] ?? {})
    .filter((k) => k !== 'choose' && !k.startsWith('any'))
    .map((k) => titleCase(stripTags(k)))
    .join(', ');

export function BackgroundStep() {
  const { view, char, setChar, sheet, ui } = useApp();
  const [changing, setChanging] = useState(false);
  const bg = sheet.analysis.background;
  const art = fluffArt(view, 'background', bg);
  const pick = (ref: string) => {
    setChar((c) => ({ ...c, background: ref }));
    setChanging(false);
    window.scrollTo(0, 0);
  };

  if (!bg || changing)
    return (
      <EntityPicker
        list={view.backgrounds}
        noun="background"
        plural="backgrounds"
        current={bg ? char.background : undefined}
        onPick={pick}
        onCancel={bg ? () => setChanging(false) : undefined}
        art={(b) => fluffArt(view, 'background', b)}
        sub={skillsOf}
        body={(b) => <BackgroundInfoBody bg={b} />}
        story={(b) => <BackgroundText bg={b} />}
      />
    );

  const specs = sheet.analysis.specs.filter((s) => s.step === 'background');
  return (
    <Chosen
      pic={ui.showArt && art ? { art, pos: '50% 35%' } : undefined}
      eyebrow={sourceName(view, bg.source)}
      name={bg.name}
      noun="background"
      onChange={() => {
        setChanging(true);
        window.scrollTo(0, 0);
      }}
      facts={shortFacts(bg, specs).map((f) => ({ value: <InlineText text={f.entry} view={view} />, label: f.label }))}
    >
      <BackgroundText bg={bg} specs={specs} />
    </Chosen>
  );
}

/** What the background simply gives, for the line under its name; anything with a choice in it stays in the list below. */
const SHORT: [RegExp, string][] = [
  [/^feat/i, 'feat'],
  [/^skill/i, 'skills'],
  [/^tool/i, 'tools'],
  [/^language/i, 'languages'],
];
function shortFacts(bg: Any, specs: ChoiceSpec[]): { name: string; label: string; entry: string }[] {
  const first = (Array.isArray(bg.entries) ? bg.entries : [])[0];
  if (first?.type !== 'list') return [];
  return (first.items ?? []).flatMap((i: Any) => {
    const label = SHORT.find(([re]) => re.test(i?.name ?? ''))?.[1];
    const ids = FACTS.find(([re]) => re.test(i?.name ?? ''))?.[1] ?? [];
    const open = specs.some((s) => ids.some((id) => s.id.startsWith(id)));
    return label && typeof i.entry === 'string' && i.entry.length < 90 && !/choose/i.test(i.entry) && (!open || label === 'feat') ? [{ name: i.name, label, entry: i.entry }] : [];
  });
}

/** Which of the background's facts a choice belongs to. */
const FACTS: [RegExp, string[]][] = [
  [/^ability/i, ['bg:ability']],
  [/^feat/i, ['bg:feats']],
  [/^skill/i, ['bg:skills']],
  [/^language/i, ['bg:langs', 'bg:stl']],
  [/^tool/i, ['bg:tools', 'bg:stl']],
];

/** What the background gives, with your choices under the fact they belong to, then the rest of its text and its story. */
function BackgroundText({ bg, specs = [] }: { bg: Any; specs?: ChoiceSpec[] }) {
  const { view } = useApp();
  const [first, ...rest] = (Array.isArray(bg.entries) ? bg.entries : []) as Any[];
  const facts: Any[] = first?.type === 'list' && first.items?.every((i: Any) => i?.name) ? first.items : [];
  const left = new Set(specs);
  const short = new Set(shortFacts(bg, specs).map((f) => f.name));
  const placed = facts.map((f): ReactNode => {
    const ids = FACTS.find(([name]) => name.test(f.name))?.[1] ?? [];
    const own = specs.filter((s) => left.has(s) && ids.some((id) => s.id.startsWith(id)));
    own.forEach((s) => left.delete(s));
    if (short.has(f.name) && !own.length) return null;
    const wide = own.some(isTabbed);
    const choices = shownSpecs(own).map((s) => <Choice key={s.id} spec={s} embedded />);
    return (
      <Fragment key={f.name}>
        <dt>{String(f.name).replace(/:$/, '')}</dt>
        <dd>
          {(!short.has(f.name) || wide) && (f.entry ? <InlineText text={f.entry} view={view} /> : <Entries entries={f.entries} view={view} />)}
          {!wide && choices}
        </dd>
        {wide && <dd className="wide">{choices}</dd>}
      </Fragment>
    );
  });
  const more = facts.length ? rest : bg.entries;
  return (
    <>
      <Lore fluff={view.fluffOf('background', bg)} view={view} max={1} />
      {placed.some(Boolean) && (
        <>
          <h3>What it gives</h3>
          <dl className="train">{placed}</dl>
        </>
      )}
      <ChoiceList specs={specs.filter((s) => left.has(s))} />
      {more?.length > 0 && (
        <div className="entries">
          <Entries entries={more} view={view} />
        </div>
      )}
    </>
  );
}

/** What a background's popup shows: the start of its lore, then what it gives, as in the book. */
function BackgroundInfoBody({ bg }: { bg: Any }) {
  const { view } = useApp();
  const lore = firstPara(view.fluffOf('background', bg)?.entries);
  return (
    <>
      {lore && <p className="lead">{lore}</p>}
      <div className="entries">
        <Entries entries={bg.entries} view={view} />
      </div>
    </>
  );
}
