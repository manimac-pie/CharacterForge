/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Some species (Relicborn, Dhampir, much homebrew) grant skill or tool proficiencies only in their book text:
 * "You gain proficiency in the Performance skill or with one kind of Musical Instrument."
 * This reads those sentences. It's strict on purpose: the whole sentence has to be understood, and anything
 * temporary, conditional or gained at a later level is left as text.
 *
 * Natural armor and natural weapons are read the same way: "When you aren't wearing armor, your base AC is 13 + your
 * Dexterity modifier"; "When you hit with them, the strike deals 1d6 + your Strength modifier slashing damage".
 */
import { stripTags } from '../data/tags';
import { ABILITIES, ABILITY_NAMES, type Ability, SKILL_NAMES, titleCase } from '../data/util';

export interface ProfPart {
  cat: 'skill' | 'tool';
  /** Granted outright. */
  fixed?: string[];
  /** Picked from a list of names, or 'anySkill' / 'anyTool' / 'anyMusicalInstrument'… */
  choose?: { from: string[]; count: number };
}

export interface TextProfs {
  /** Every part is granted, or (`or`) you pick one thing out of all of them. */
  mode: 'and' | 'or';
  parts: ProfPart[];
}

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
const NUM = '(?:any )?(a|an|one|two|three|four)';
const CHOICE = '(?: of your choice)?';
const GRANT = /^(?:if you don't keep any of those elements or you choose this lineage at character creation, |additionally, |in addition, )?you (?:also )?(?:(?:gain|have) proficiency|are proficient) (?:in|with) (.+)$/;
const FROM_LIST = new RegExp(`^${NUM} (?:of the following )?skills?${CHOICE}(?:,? (?:chosen )?from(?: among)?(?: the following)?(?: skills)?)?[:,]? (.+)$`);
const ANY_SKILL = new RegExp(`^${NUM} (?:other |additional )?skills?${CHOICE}$`);
const ANY_TOOL = new RegExp(`^${NUM} (?:(?:kind|type|set)s? of )?(tool|musical instrument|gaming set|artisan's tool)s?${CHOICE}$`);
const TOOL_KEYS: Record<string, string> = { tool: 'anyTool', 'musical instrument': 'anyMusicalInstrument', 'gaming set': 'anyGamingSet', "artisan's tool": 'anyArtisansTool' };

/** "the Insight, Perception, or Survival" → the skills and how they're joined; null if any of it isn't a skill. */
function skillList(text: string): { names: string[]; or: boolean } | null {
  const names = text
    .replace(/ skills?$/, '')
    .split(/,? (?:and|or) |, /)
    .map((n) => n.replace(/^the /, '').replace(/ skill$/, '').replace(/^\w+ ?\(([\w ]+)\)$/, '$1').trim());
  const or = / or /.test(text);
  if (!names.every((n) => SKILL_NAMES.includes(n)) || (or && / and /.test(text))) return null;
  return { names, or };
}

function parsePart(text: string): ProfPart | null {
  let m = ANY_SKILL.exec(text);
  if (m) return { cat: 'skill', choose: { from: ['anySkill'], count: NUMBERS[m[1]] } };
  m = ANY_TOOL.exec(text);
  if (m) return { cat: 'tool', choose: { from: [TOOL_KEYS[m[2]]], count: NUMBERS[m[1]] } };
  m = FROM_LIST.exec(text);
  if (m) {
    const list = skillList(m[2]);
    return list && list.names.length > NUMBERS[m[1]] ? { cat: 'skill', choose: { from: list.names, count: NUMBERS[m[1]] } } : null;
  }
  const list = skillList(text.replace(/^(?:either |your choice of )/, ''));
  if (!list) return null;
  return list.or ? { cat: 'skill', choose: { from: list.names, count: 1 } } : { cat: 'skill', fixed: list.names };
}

/** What one sentence grants, or null when it isn't a plain, permanent skill/tool proficiency. */
export function parseProfSentence(sentence: string): TextProfs | null {
  const s = stripTags(sentence).toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (/\buntil\b/.test(s)) return null;
  const m = GRANT.exec(s);
  if (!m) return null;
  const what = m[1].replace(/,? and (?:(?:while )?you|can|have|advantage|do not) .*$/, '');
  const whole = parsePart(what);
  if (whole) return { mode: 'and', parts: [whole] };
  // "the Performance skill or with one kind of musical instrument": two parts, each understood on its own.
  for (const j of what.matchAll(/,? (and|or) (?:(?:in|with) )?/g)) {
    const parts = [parsePart(what.slice(0, j.index)), parsePart(what.slice(j.index + j[0].length))];
    if (!parts[0] || !parts[1]) continue;
    const mode = j[1] as 'and' | 'or';
    // "One skill or two tools" isn't a single pick.
    if (mode === 'or' && parts.some((p) => (p!.choose?.count ?? p!.fixed!.length) !== 1)) return null;
    return { mode, parts: parts as ProfPart[] };
  }
  return null;
}

/** The proficiencies a species trait's text grants from level 1. */
export function traitProfs(trait: any): TextProfs[] {
  const text = (trait?.entries ?? []).filter((e: unknown) => typeof e === 'string').join(' ');
  const out: TextProfs[] = [];
  for (const sentence of stripTags(text).split(/(?<=[.!?])\s+/)) {
    // From here on the trait is about a later level or a temporary effect.
    if (/\b(?:levels?|until|minutes?|hours?|rounds?)\b/i.test(sentence)) break;
    const p = parseProfSentence(sentence);
    if (p) out.push(p);
  }
  return out;
}

export interface NaturalArmor {
  base: number;
  /** The modifiers added to it. */
  abilities: Ability[];
  /** The species gets nothing from armor (Tortle); shields still count. */
  noArmor: boolean;
}

const MOD = `(?: ?(?:\\+|plus) ?(?:your )?(?:${ABILITIES.map((a) => ABILITY_NAMES[a].toLowerCase()).join('|')}) modifier)`;
// Nothing may follow the formula but the end of the clause: "13 + your Dexterity or Constitution modifier" is a choice.
const AC_IS = new RegExp(`\\b(base )?(?:ac|armor class) (?:is|of|equals|is equal to) (\\d+)(${MOD}*)(?=$|[.,;]| \\()`);
const UNARMORED = /(?:aren't|are not|not) wearing (?:any )?armor|wearing no armor/;
const NO_ARMOR = /can't wear light, medium, or heavy armor|gain no benefit from wearing armor/;

/** The armor class a species trait's text gives by itself, from level 1. */
export function traitArmor(trait: any): NaturalArmor | null {
  const text = stripTags((trait?.entries ?? []).filter((e: unknown) => typeof e === 'string').join(' '))
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ');
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (/\b(?:levels?|until|minutes?|hours?|rounds?|actions?)\b/.test(s)) break;
    const m = AC_IS.exec(s);
    if (m && (m[1] || UNARMORED.test(s))) return { base: Number(m[2]), abilities: ABILITIES.filter((a) => m[3].includes(ABILITY_NAMES[a].toLowerCase())), noArmor: NO_ARMOR.test(text) };
  }
  return null;
}

/** Claws, horns, a bite: something to make unarmed strikes with. */
export interface Strike {
  name: string;
  /** Its damage dice; without any, 1 like a plain unarmed strike. */
  dice?: string;
  types: string[];
  /** Added to the damage when it isn't Strength (a dhampir's bite). */
  damageAbility?: Ability;
  /** Added to the attack roll too. */
  attackAbility?: Ability;
}

const ABILITY_WORD = ABILITIES.map((a) => ABILITY_NAMES[a].toLowerCase()).join('|');
const PLUS_MOD = `(?:\\+|plus) your (?<ability>${ABILITY_WORD}) modifier`;
const STRIKES = [
  // "you deal slashing damage equal to 1d4 + your Strength modifier"
  new RegExp(`(?<type>\\w+) damage equal to (?<dice>\\d+d\\d+) ${PLUS_MOD}`),
  // "the strike deals 1d6 + your Strength modifier slashing damage"
  new RegExp(`deals? (?<dice>\\d+d\\d+) ${PLUS_MOD} (?<type>\\w+) damage`),
  // "your unarmed strikes, which deal 1d4 slashing damage on a hit"; "It deals 1d4 piercing damage on a hit"
  /deals? (?<dice>\d+d\d+) (?<type>\w+) damage on a hit/,
  // "Your Unarmed Strike deal Slashing damage instead of Bludgeoning damage"
  /^your unarmed strikes? deals? (?<type>\w+) damage instead of bludgeoning/,
];
const BOTH_ROLLS = new RegExp(`you add your (${ABILITY_WORD}) modifier, instead of your strength modifier, to the attack and damage rolls`);

/** The natural weapons a species trait's text gives, always there from level 1. */
export function traitStrikes(trait: any): Strike[] {
  const text = stripTags((trait?.entries ?? []).filter((e: unknown) => typeof e === 'string').join(' '))
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, ' ');
  if (!/unarmed strike|natural weapon/.test(text)) return [];
  const out: Strike[] = [];
  let both: Ability | undefined;
  const abilityOf = (word: string | undefined) => ABILITIES.find((a) => ABILITY_NAMES[a].toLowerCase() === word);
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (/\b(?:levels?|until|minutes?|hours?|rounds?|bonus action|shifted)\b/.test(s)) break;
    both ??= abilityOf(BOTH_ROLLS.exec(s)?.[1]);
    const m = STRIKES.map((re) => re.exec(s)?.groups).find(Boolean);
    if (!m) continue;
    // A trait with two of them names each: "If you hit with your bite…", "If you hit with your constrict attack…"
    const own = /hit with your (?!unarmed)([a-z]+)/.exec(s)?.[1];
    const ability = both ?? abilityOf(m.ability);
    out.push({
      name: own ? titleCase(own) : m.dice ? String(trait.name) : 'Unarmed Strike',
      dice: m.dice,
      types: [m.type],
      ...(ability && ability !== 'str' ? { damageAbility: ability } : {}),
      ...(both ? { attackAbility: both } : {}),
    });
  }
  return out;
}
