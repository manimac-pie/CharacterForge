/** Opening the popover for a linked word in book text ({@condition Prone}, {@variantrule Short Rest|XPHB}…). */
import type { DataView } from '../data/view';
import type { Any } from '../data/util';

export interface Term {
  tag: string;
  name: string;
  source?: string;
}

/** What each kind of link is called in the popover. */
export const TERM_KINDS: Record<string, string> = {
  spell: 'Spell',
  feat: 'Feat',
  item: 'Item',
  optfeature: 'Option',
  condition: 'Condition',
  status: 'Status',
  disease: 'Disease',
  variantrule: 'Rule',
  action: 'Action',
  sense: 'Sense',
  skill: 'Skill',
  itemMastery: 'Weapon mastery',
  language: 'Language',
  creature: 'Beast',
};

/** The book entry a link points to, if it has text to show. */
export function termEntity(view: DataView | undefined, t: Term): Any | undefined {
  if (!view || !TERM_KINDS[t.tag]) return undefined;
  const e = view.findTerm(t.tag, t.name, t.source);
  return e?.entries?.length ? e : undefined;
}

let listener: ((t: Term, anchor: HTMLElement) => void) | undefined;
export const onTerm = (fn: typeof listener) => {
  listener = fn;
};
export const openTerm = (t: Term, anchor: HTMLElement) => listener?.(t, anchor);
