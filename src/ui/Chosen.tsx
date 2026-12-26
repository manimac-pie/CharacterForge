import { type ReactNode, useState } from 'react';
import { Pic } from './Pic';
import type { SubclassPic } from './subclassArt';

export interface Fact {
  value: ReactNode;
  label: string;
}

/**
 * Anything the character has chosen (class, background, species, subclass), always in the same layout: the picture on the
 * left, and on the right the book, the name with "Change class" beside it, the facts between two rules, then the text.
 */
export function Chosen({ pic, control, eyebrow, name, noun, tagline, onChange, facts = [], part, children }: {
  /** Its picture; the layout does without when there is none or it can't be loaded. */
  pic?: SubclassPic;
  /** Set beside the name, or above the picture on narrow screens (the class's level). */
  control?: ReactNode;
  eyebrow?: ReactNode;
  name: string;
  /** What it is, for its button: "Change class". */
  noun: string;
  tagline?: string;
  onChange: () => void;
  facts?: Fact[];
  /** Part of another page (the subclass): a smaller name, and a smaller picture on the right that the text runs around. */
  part?: boolean;
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState<string>();
  const picture = pic && pic.art.url !== failed ? pic : undefined;
  return (
    <div className={`chz ${part ? 'part' : ''} ${picture ? '' : 'noart'}`}>
      {control && <div className="chz-ctl">{control}</div>}
      {picture && (
        <div className="chz-l">
          <div className="chz-pic">
            <Pic pic={picture} onFail={() => setFailed(picture.art.url)} />
          </div>
          {picture.art.credit && <div className="chz-credit">Art: {picture.art.credit}</div>}
        </div>
      )}
      <div className="chz-r">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <div className="chz-hd">
          <h2>{name}</h2>
          <button className="btn secondary sm" onClick={onChange}>
            Change {noun}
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
