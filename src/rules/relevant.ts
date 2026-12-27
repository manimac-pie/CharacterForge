/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What of a feature's book text matters once the character is made, for the pages behind the sheet. The words stay the
 * book's own: whole sentences, rows and sections are left out, nothing is rewritten. Left out are
 * - making the character: what to choose, what it gives that's already filled in on the sheet, what to swap when you gain a level;
 * - levels the character hasn't reached;
 * - options that weren't picked (the picked ones are features of their own);
 * - an opening line that only sets the mood.
 * It's strict on purpose: a sentence it doesn't recognize stays.
 */
import { stripTags } from '../data/tags';
import type { Any } from '../data/util';

export interface RelevantFor {
  /** The level the text counts in: of the class it belongs to, or the character's. */
  level: number;
  /** The feature a "ref…" entry stands for. */
  find: (ref: Any) => Any | undefined;
  /** An option of this feature that wasn't picked, or that's on the page as a feature of its own. */
  without?: (heading: string) => boolean;
}

const plain = (s: string) => stripTags(s).replace(/’/g, "'").replace(/\s+/g, ' ').trim();

/** Text as sentences, tags and brackets kept whole. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if ('{('.includes(text[i])) depth++;
    else if ('})'.includes(text[i])) depth = Math.max(0, depth - 1);
    else if (!depth && text[i] === ' ' && /[.!?][)}"”’']*$/.test(text.slice(Math.max(0, i - 4), i)) && /^["“‘({]?[A-Z@]/.test(text.slice(i + 1, i + 3))) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, text.slice(from)].filter((s) => s.trim());
}

/* ------------------------------------------------------------- later levels */

const NTH = String.raw`\d+(?:st|nd|rd|th)?(?: \([^)]*\))?`;
const NTHS = `${NTH}(?:,? (?:and|or) ${NTH}|, ${NTH})*`;
const AT_LEVEL = new RegExp(String.raw`\b(?:reach(?:es|ing)?|at|by|from|become an?) (?:[a-z' ]{0,25}\blevels? (${NTHS})|(${NTHS})[ -]level\b)`, 'gi');
const OPENS_WITH_LEVEL = /^(?:(?:also|additionally|in addition|finally),? )?(?:when|once|after|starting|beginning|at|by|from|upon)\b[^,]*\blevels?\b/i;
/** "The damage increases by 1d6 when you reach…": all it says is what changes then. */
const CHANGES = /^[^,;]*\b(?:increas\w+|improves?|becomes?|changes?|additional|another|again|more|twice|three times)\b/i;

/** The levels a sentence is about, if all it's about is what you get at them. */
function levelsOf(s: string): number[] {
  if (!OPENS_WITH_LEVEL.test(s) && !(CHANGES.test(s) && !/\bcast/i.test(s))) return [];
  return [...s.matchAll(AT_LEVEL)].flatMap((m) => [...(m[1] ?? m[2]).replace(/\([^)]*\)/g, '').matchAll(/\d+/g)].map((n) => Number(n[0])));
}
const isLater = (s: string, level: number) => {
  const at = levelsOf(s);
  return at.length > 0 && at.every((l) => l > level);
};
/** Goes on about the sentence before it. */
const FOLLOWS = /^(?:once you|when you do|if you do|until then|this|these|that|those|it|its|each of|doing so|you can't do so)\b/i;

/* ----------------------------------------------------- making the character */

const PICKED = String.raw`(?:cantrips?|spells?|languages?|skills?|tools?|maneuvers?|invocations?|feats?|metamagic|options?|plans?|infusions?|disciplines?|talents?|proficienc\w+|expertise|roles?|runes?|styles?|enem\w+|terrains?|weapons?)`;
const SETUP: RegExp[] = [
  // Gaining a level
  /\b(?:when|whenever|each time) you (?:gain|reach) (?:an?|another) (?:new )?(?:[\w']+ )?levels?\b.*\b(?:replace|swap|change|add|learn|choose)\b/i,
  /\b(?:replace|swap|change)\b.*\b(?:when|whenever|each time) you (?:gain|reach) (?:an?|another)\b.*\blevel\b|^each time you learn\b.*\breplace\b/i,
  /\breach a level in this class that grants the ability score improvement\b/i,
  /\bgain this feature again\b/i,
  // How many you may choose
  /\b(?:in|from) the (?:cantrips|spells|prepared spells|invocations|plans|infusions|weapon mastery|talents|disciplines|maneuvers)(?: known)? column\b/i,
  /\btable shows how many spell slots\b/i,
  /^the number of spells on your list\b|^whenever that number increases\b|\bmust be of a level for which you have spell slots\b|\bdon't count against the number of spells you can prepare\b/i,
  // Ability scores, already added up
  /\b(?:increases?|increasing) (?:your|one|two|either|an) .*\bscores?\b|\b(?:ability )?scores? (?:above|to a maximum of) \d+|^your [\w ,]+ scores? increases? by \d/i,
  /\binstead take a feat\b/i,
  /\bproficiency\b.*\bif you don't already have it\b/i,
  // 2014 totems: the animal you picked says what it does
  /\bbased on (?:a|the) totem animal of your choice\b|^you can choose the same animal\b/i,
  // 2014 rangers
  /\bfavored (?:enemy|terrain): |^alternatively, you can select\b|^as you gain levels, your choices\b/i,
  // Notes to whoever is choosing
  /\b(?:is|are) recommended\b/i,
  /\b(?:take|gain|select) this (?:feat|invocation|option) more than once\b|^each time you (?:do so|take (?:it|this feat)), (?:you must )?choose\b|\bcan't (?:take|pick) (?:a|the same) .* more than once\b/i,
  /^(?:for .*, )?see (?:also )?(?:chapter|the)\b|^the information below\b|\b(?:options|section)\b.*\b(?:later in|end of|alphabetical order)\b|\bin alphabetical order\b/i,
  /^\d+\w\w-level [\w ]+ feature\b[^.]*$/i,
];
/** Sentences that would be setup, if they weren't about something you do in play. */
const IN_PLAY = /\b(?:actions?|reaction|rests?|turns?|minutes?|hours?|rituals?|temporarily|expend|until|while|whenever you (?!gain|reach)|(?:when|if) you (?:hit|cast|use|take|deal|make|roll|fail)|damage|creatures?|targets?)\b/i;
const GAINS: RegExp[] = [
  new RegExp(String.raw`\b(?:learn|know|gain|choose|pick|add|select)s?\b(?! the ability).*\b${PICKED}\b.*\b(?:of (?:your|his or her) choice|your choice of|to learn|from (?:the|any|that|among)\b.*\b(?:lists?|class(?:es)?|tables?|schools?|section)\b)`, 'i'),
  new RegExp(String.raw`\b(?:learn|know|gain|choose|pick|add|select)s?\b.*\b(?:of (?:your|his or her) choice|your choice of|one of (?:the following|your)|two of (?:the following|your))\b.*\b${PICKED}\b`, 'i'),
  /\bone of the following .*\bof your choice\b/i,
  /\bspeak, read, and write\b/i,
];
const PROFICIENT = /^(?:[^,.]*, )?(?:you|it|he or she|the \w+) (?:also |additionally )?(?:gains?|have|has|becomes?|are|is) (?:your choice of )?(?:proficien|training|expertise)/i;
const CONDITIONAL = /\b(?:if|advantage|bonus to|double|you can|checks?|counts?|ignore|improvised)\b/i;

const isSetup = (s: string) => SETUP.some((r) => r.test(s)) || (!IN_PLAY.test(s) && (GAINS.some((r) => r.test(s)) || (PROFICIENT.test(s) && !CONDITIONAL.test(s))));
/** Can't be read without the sentence before it: "You always have that spell prepared." */
const POINTS_BACK = /\b(?:that|those|chosen) (?:\w+ )?(?:spells?|cantrips?|skills?|weapons?|kinds?|types?|choices?|options?|enem\w+|terrains?|abilit\w+|one|creatures?)\b|\bthe (?:chosen|spell|cantrip)\b|\bknowing this language\b|\bone of (?:those|them)\b|^(?:it|they|this|these|those)\b/i;

/* ------------------------------------------------------------------- walking */

/** Sections that are only about making the character; what was picked for them is there by its own name. */
const SETUP_NAME = /^(?:ability score (?:increase|improvement)|epic boon|repeatable|prerequisites?|expanded spell list|optional rule.*|[\w ]+ subclass|(?:additional )?fighting style|eldritch invocations|pact boon|(?:bardic|cantrip|eldritch|martial|sorcerous) versatility|bladesinger styles)$/i;
const CASTING = /^(?:spellcasting|pact magic)$/i;
/** The part of a class's spellcasting you look up in play; the rest is choosing spells, or on the spell pages. */
const CASTS = /\brests?\b|\britual|\bfocus\b|\bcomponents?\b|\bactions?\b/i;
/** Sidebars with ideas for playing or building the character, not rules. */
const ADVICE = /^(?:crafting more magic items|the magic of artifice|artificer infusions|a bard's repertoire|breaking your oath|spirit tales|it's your swarm|membership in knightly orders|becoming a hag)$/i;
/** Points at the list or table under it. */
const LEADS_TO = /:$|\b(?:table|following|below)\b/i;

const isText = (e: unknown): e is string => typeof e === 'string';
/** All of it is about a level that's still to come. */
const opensLater = (entries: unknown[], level: number) => isText(entries[0]) && isLater(plain(sentences(entries[0])[0] ?? ''), level);

function textOf(text: string, o: RelevantFor, casting: boolean): { text: string; later: boolean; setup: boolean } {
  const all = sentences(text).map((raw) => ({ raw, s: plain(raw), why: '' as '' | 'later' | 'setup' }));
  let gone = false;
  // A paragraph that opens with a later level is about that level.
  const allLater = isLater(all[0]?.s ?? '', o.level);
  for (const x of all) {
    if (isLater(x.s, o.level) || (gone && FOLLOWS.test(x.s)) || (allLater && !levelsOf(x.s).length)) x.why = 'later';
    gone = x.why === 'later';
  }
  let next: (typeof all)[number] | undefined;
  for (const x of [...all].reverse()) {
    if (x.why) continue;
    if ((casting && !CASTS.test(x.s)) || (isSetup(x.s) && !(next && POINTS_BACK.test(next.s)))) x.why = 'setup';
    else next = x;
  }
  const last = all[all.length - 1]?.why;
  return { text: all.filter((x) => !x.why).map((x) => x.raw).join(' '), later: last === 'later', setup: last === 'setup' };
}

function tableOf(t: Any, level: number): Any | undefined {
  const labels = ((t.colLabels ?? []) as unknown[]).map((l) => plain(String(l)));
  const cells = (r: any): any[] => (Array.isArray(r) ? r : (r?.row ?? []));
  const num = (c: any) => parseInt(plain(String(c?.roll ? '' : c)), 10);
  // The plans you know are features of their own.
  if (/^magic item plan$/i.test(labels[0] ?? '')) return undefined;
  let rows: any[] = t.rows ?? [];
  const min = labels.findIndex((l) => /^min\b.*\blevel$/i.test(l));
  if (min >= 0) rows = rows.filter((r) => !(num(cells(r)[min]) > level));
  if (/^(?!.*\b(?:spell|slot)\b).*\blevels?$/i.test(labels[0] ?? '')) {
    rows = rows.filter((r) => !(num(cells(r)[0]) > level));
    // Spells add up; anything else (the strongest beast you can be) is what the last row says.
    if (!JSON.stringify(rows).includes('{@spell')) rows = rows.slice(-1);
  }
  return rows.length ? { ...t, rows } : undefined;
}

function walk(list: any[], o: RelevantFor, casting: boolean, depth: number): any[] {
  const out: any[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!isText(e)) {
      out.push(...nodeOf(e, o, casting, depth));
      continue;
    }
    const own = textOf(e, o, casting);
    const under = list[i + 1];
    const all = sentences(e);
    const last = all[all.length - 1] ?? '';
    if (['list', 'table', 'options'].includes(under?.type) && LEADS_TO.test(plain(last))) {
      // A list goes with the sentence that introduces it. "Choose one of the following options:" stays when the options say what they do.
      i++;
      const told = under.type === 'list' && (under.items ?? []).some((x: any) => x?.name);
      const kept = own.later || (own.setup && !told) ? [] : nodeOf(under, o, casting, depth);
      const rest = own.later || own.setup ? own.text : own.text.slice(0, -last.length).trim();
      const text = kept.length ? [rest, last].filter(Boolean).join(' ') : rest;
      out.push(...(text ? [text] : []), ...kept);
    } else if (own.text) out.push(own.text);
  }
  // "You gain the following benefits." and then nothing
  const end = out[out.length - 1];
  if (isText(end) && end !== list[list.length - 1] && /:$|\bfollowing (?:benefits?|traits?|features?)\.$/i.test(plain(end))) out.pop();
  return out;
}

function nodeOf(e: any, o: RelevantFor, casting: boolean, depth: number): any[] {
  if (!e || typeof e !== 'object') return e == null ? [] : [e];
  if (e.type === 'quote' || (e.type === 'inset' && ADVICE.test(plain(e.name ?? '')))) return [];
  if (e.name && (SETUP_NAME.test(plain(e.name)) || o.without?.(plain(e.name)))) return [];
  // Picks from a list are features of their own; without a number to pick, all of it is yours.
  if (e.type === 'options') return e.count ? [] : walk(e.entries ?? [], o, casting, depth);
  if (e.type === 'refOptionalfeature' || e.type === 'refFeat') return [];
  if (/^ref/.test(e.type ?? '')) {
    const to = depth < 4 ? o.find(e) : undefined;
    return to ? nodeOf({ type: 'entries', name: to.name, entries: to.entries }, o, false, depth + 1) : [];
  }
  // Save DC and attack modifier are on the sheet.
  if (casting && /^ability/.test(e.type ?? '')) return [];
  if (e.type === 'table') return [tableOf(e, o.level)].filter(Boolean);
  if (e.type === 'list') {
    const items = (e.items ?? []).flatMap((x: any) => (isText(x) ? (isLater(plain(x), o.level) || (casting && !CASTS.test(plain(x))) ? [] : [x]) : nodeOf(x, o, casting, depth)));
    return items.length ? [{ ...e, items }] : [];
  }
  if (isText(e.entry)) return isLater(plain(e.entry), o.level) ? [] : [e];
  if (!Array.isArray(e.entries)) return [e];
  // Copying spells into a spellbook is something you do between adventures.
  const inside = casting && !/^(?:copying|replacing)\b/i.test(plain(e.name ?? ''));
  if (opensLater(e.entries, o.level)) return [];
  const entries = walk(e.entries, o, inside, depth);
  return entries.length ? [{ ...e, entries }] : [];
}

/** Says something you can do, have, need or roll. */
const RULE = /\d|\b(?:can|can't|cannot|may|must|don't|doesn't|aren't|gains?|regains?|have|has|knows?|choose|equals?|increases?|advantage|disadvantage|resistance|immun\w+|proficien\w+|expertise|actions?|reaction|damage|saves?|saving|speed|hit points?|spells?|cast|levels?|checks?|rolls?|dice|die|rests?|turns?|feet|armor|weapons?|attacks?|points?|always|never|instead|whenever|when (?:you|this)|while (?:active|you)|if|once|until|unless|represented|following|treat|count|considered|becomes?|friendly|obeys?|understand|understood|cantrips?|movement)\b|:$/i;
/** "At 3rd level, …" */
const SINCE = /^(?:(?:starting|beginning) )?(?:at|by|from|when you reach) \d+\w\w level, /i;
/** "…write its name on that page.", after "A new page appears in your Book of Shadows." */
const speaksOf = (s: string, before: string) => [...s.matchAll(/\b(?:that|those|this|these) (?!your?\b)(\w{4,})/gi)].some((m) => new RegExp(`\\b${m[1]}`, 'i').test(before));

/** Without an opening sentence that has no rule in it: "In battle, you fight with primal ferocity." `alone`: it's all the book says. */
function withoutMood(list: unknown[], alone: boolean): unknown[] {
  const [first, ...rest] = list;
  if (!isText(first)) return list;
  const [open, ...more] = sentences(first);
  const next = more[0] ?? (isText(rest[0]) ? rest[0] : '');
  if (RULE.test(plain(open).replace(SINCE, '')) || (alone && !next && !rest.length) || (more[0] && FOLLOWS.test(plain(more[0]))) || speaksOf(plain(next), plain(open))) return list;
  return withoutMood(more.length ? [more.join(' '), ...rest] : rest, alone);
}

/** A feature's text without what only matters while making the character; empty when that's all it was. */
export function relevant(name: string, entries: unknown[] | undefined, o: RelevantFor): unknown[] {
  if (!entries || SETUP_NAME.test(name) || opensLater(entries, o.level)) return [];
  const kept = walk(entries, o, CASTING.test(name), 0);
  return withoutMood(kept, kept.length === entries.length && kept.every((e, i) => e === entries[i]));
}
