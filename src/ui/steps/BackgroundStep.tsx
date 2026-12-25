import { type ReactNode, useState } from 'react';
import { stripTags } from '../../data/tags';
import { type Any, titleCase } from '../../data/util';
import type { ChoiceSpec } from '../../rules/types';
import { Art, fluffArt } from '../Art';
import { Choice, ChoiceList } from '../Choice';
import { shownSpecs } from '../choiceProgress';
import { useApp } from '../context';
import { Entries, Lore } from '../Entries';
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

  return (
    <div className="ent of-background">
      <button className="backlink" onClick={() => setChanging(true)}>
        ‹ Back to choose background
      </button>
      {ui.showArt && art && <Art className="ent-art" credit art={art} show />}
      <div className="ent-tx">
        <div className="ent-hd">
          <h2>{bg.name}</h2>
          <button className="link" onClick={() => setChanging(true)}>
            change
          </button>
        </div>
        <BackgroundText bg={bg} specs={sheet.analysis.specs.filter((s) => s.step === 'background')} />
        <p className="eyebrow">{sourceName(view, bg.source)}</p>
      </div>
    </div>
  );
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
  const placed = facts.map((f): ReactNode => {
    const ids = FACTS.find(([name]) => name.test(f.name))?.[1] ?? [];
    const own = specs.filter((s) => left.has(s) && ids.some((id) => s.id.startsWith(id)));
    own.forEach((s) => left.delete(s));
    return (
      <div key={f.name}>
        <Entries entries={[f]} view={view} />
        {shownSpecs(own).map((s) => (
          <Choice key={s.id} spec={s} embedded />
        ))}
      </div>
    );
  });
  return (
    <>
      {facts.length > 0 && <div className="gives entries">{placed}</div>}
      <ChoiceList specs={specs.filter((s) => left.has(s))} />
      <div className="entries">
        <Entries entries={facts.length ? rest : bg.entries} view={view} />
      </div>
      <Lore fluff={view.fluffOf('background', bg)} view={view} max={99} />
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
