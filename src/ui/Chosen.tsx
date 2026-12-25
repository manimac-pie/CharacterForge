import { type ReactNode, useState } from 'react';
import { Pic } from './Pic';
import type { SubclassPic } from './subclassArt';

export interface Fact {
  value: ReactNode;
  label: string;
}

/**
 * Anything the character has chosen (class, background, species, subclass), always in the same layout: the picture on the
 * left, and on the right the book, the name with Change beside it, the facts between two rules, then the text.
 */
export function Chosen({ pic, aside, eyebrow, name, tagline, onChange, facts = [], part, children }: {
  /** Its picture; the layout does without when there is none or it can't be loaded. */
  pic?: SubclassPic;
  /** Under the picture (the class's level). */
  aside?: ReactNode;
  eyebrow?: ReactNode;
  name: string;
  tagline?: string;
  onChange: () => void;
  facts?: Fact[];
  /** Part of another page (the subclass): a smaller name. */
  part?: boolean;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState<string>();
  const picture = pic && pic.art.url !== failed ? pic : undefined;
  return (
    <div className={`chz ${part ? 'part' : ''} ${picture ? '' : 'noart'}`}>
      {(picture || aside) && (
        <div className="chz-l">
          {picture && (
            <div className="chz-pic">
              <Pic pic={picture} onFail={() => setFailed(picture.art.url)} />
            </div>
          )}
          {picture?.art.credit && <div className="chz-credit">Art: {picture.art.credit}</div>}
          {aside}
        </div>
      )}
      <div className="chz-r">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <div className="chz-hd">
          <h2>{name}</h2>
          <button className="link" onClick={onChange}>
            Change
          </button>
        </div>
        {tagline && <p className="chz-tl">{tagline}</p>}
        {facts.length > 0 && (
          <div className="chz-facts">
            {facts.map((f) => (
              <span key={f.label}>
                <b>{f.value}</b> {f.label}
              </span>
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
