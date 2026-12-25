/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What the magic items you carry do to the numbers on your sheet: "You gain a +1 bonus to AC and saving throws while
 * you wear this cloak", "Your Strength score is 19 while you wear these gauntlets".
 *
 * Read from the item's own text, sentence by sentence, and only for the kinds of bonus the data says it has. Strict on
 * purpose: anything that takes an action, lasts a while or is meant for others stays text. Like armor, an item counts
 * as worn (or held) when it's in your pack.
 */
import { stripTags } from '../data/tags';
import { ABILITIES, ABILITY_NAMES, type Ability, type Any } from '../data/util';
import { isMundane } from '../data/magicItems';
import { type NaturalArmor, traitArmor } from './speciesText';
import type { AcWhile } from './types';

export interface ItemEffects {
  ac?: { amount: number; while: AcWhile };
  /** Robe of the Archmagi: an armor class of its own. */
  armor?: NaturalArmor;
  /** To the saving throws of these abilities. */
  saves: { abilities: Ability[]; amount: number }[];
  checks: number;
  /** `cls`: only for those classes' spells, lower case. */
  spellAttack?: { amount: number; cls?: string[] };
  spellDc?: { amount: number; cls?: string[] };
  unarmed: number;
  profBonus: number;
  /** An ability score becomes this, unless it's higher already. */
  setScores: { ability: Ability; score: number }[];
  addScores: { ability: Ability; amount: number; max: number }[];
  /** `walk` is the least your own speed can be. */
  speeds: Record<string, number | 'walk'>;
  speedBonus: number;
  heavyArmorOk: boolean;
  resist: string[];
  immune: string[];
  conditionImmune: string[];
}

const code = (i: Any) => String(i.type ?? '').split('|')[0];
/** Something that lasts a while: the paragraph isn't about what's always true. */
const PASSES = /\bfor (?:up to |the next )?(?:\d+|one|an?|\d*d\d+)[ -](?:minute|hour|round|day)s?\b|\bfor the duration\b|\buntil\b|\blasts\b|\bwhich last\b|\bwhile (?:furious|in this|in cloud)\b|\bonce you\b/;
/** "When you hit…", "As an action…", "If you already have…": what follows isn't always true. */
const ONLY_WHEN = /\b(?:minutes?|hours?|days?|rounds?|turns?|actions?|charges?|reactions?|next|once|each creature|other creatures|when you (?:use|roll|cast)|while you blow|if you already)\b/;
/** A bonus to only some of the rolls. */
const ONLY_SOME = /\b(?:against|to maintain|with a roll|checks made|made to|you make (?:to|before))\b/;
/** "If you help slay an air elemental…, you gain access to the following additional properties:" */
const ONLY_IF = /\b(?:if you (?:help|slay|kill|are inside)|required piety|for the duration|until|minutes?|hours?|as an? (?:bonus )?action)\b[^:]*:$/;
const ABILITY = ABILITIES.map((a) => ABILITY_NAMES[a].toLowerCase()).join('|');
const abilityOf = (word: string) => ABILITIES.find((a) => ABILITY_NAMES[a].toLowerCase() === word)!;
const MODES: Record<string, string> = { fly: 'fly', flying: 'fly', swim: 'swim', swimming: 'swim', climb: 'climb', climbing: 'climb', burrow: 'burrow', burrowing: 'burrow' };

/** The sentences of an item's text about what it always does, lower case; tables left out. */
function sentences(entries: any): string[] {
  const out: string[] = [];
  const walk = (n: any) => {
    if (Array.isArray(n)) {
      for (const x of n) {
        walk(x);
        // What a paragraph like that introduces isn't always true either.
        if (typeof x === 'string' && ONLY_IF.test(plain(x))) break;
      }
    } else if (typeof n === 'string') {
      const all = plain(n).split(/(?<=[.!?])\s+/);
      const passing = all.findIndex((x) => PASSES.test(x) && !/loses its magic/.test(x));
      // "In addition, you can … for 1 minute" adds to what was said; anything else says how long that lasts.
      out.push(...(passing < 0 ? all : /^(?:in addition|additionally|you can also)/.test(all[passing]) ? all.slice(0, passing) : []));
    } else if (n && typeof n === 'object' && n.type !== 'table') [n.entries, n.items, n.entry].forEach((x) => x && walk(x));
  };
  walk(entries);
  return out;
}

const plain = (s: string) => stripTags(s).toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();

const cache = new WeakMap<Any, ItemEffects | null>();

export function itemEffects(item: Any): ItemEffects | null {
  if (!cache.has(item)) cache.set(item, read(item));
  return cache.get(item)!;
}

function read(item: Any): ItemEffects | null {
  // Potions and scrolls are used up; a deck does what the drawn card says.
  if (isMundane(item) || ['P', 'SC'].includes(code(item)) || /^deck of/i.test(item.name)) return null;
  const e: ItemEffects = { saves: [], checks: 0, unarmed: 0, profBonus: 0, setScores: [], addScores: [], speeds: {}, speedBonus: 0, heavyArmorOk: false, resist: [], immune: [], conditionImmune: [] };
  const all = sentences(item.entries);
  let any = false;
  const hit = <T>(v: T): T => ((any = true), v);
  const always = (s: string, m: RegExpExecArray) => !ONLY_WHEN.test(s.slice(0, m.index));

  const own = traitArmor({ entries: all });
  if (own) e.armor = hit(own);

  for (const s of all) {
    let m = /(?:\byou (?:also )?(?:gain|have)|\bgrants? you|\bgives? you) an? (?:additional )?\+(\d) (?:magic )?bonus to (.+)$/.exec(s);
    if (m && always(s, m) && !ONLY_SOME.test(m[2])) {
      const n = Number(m[1]);
      const to = m[2];
      if (item.bonusAc && !['LA', 'MA', 'HA', 'S'].includes(code(item)) && /^(?:your )?(?:ac|armor class)\b|,? and (?:your )?(?:ac|armor class)\b/.test(to)) {
        const noShield = /(?:no|not|n't)(?: \w+){0,3} shield|or use a shield/.test(to);
        e.ac = hit({ amount: n, while: /armor and|wear armor|wearing no armor/.test(to) ? 'unarmored' : noShield ? 'noShield' : 'always' });
      }
      const save = new RegExp(`(?:any )?((?:${ABILITY})(?:(?:, (?:and |or )?| and | or )(?:${ABILITY}))* )?saving throws?(?! dcs?)\\b`).exec(to);
      if (item.bonusSavingThrow && save) e.saves.push(hit({ abilities: save[1] ? ABILITIES.filter((a) => save[1].includes(ABILITY_NAMES[a].toLowerCase())) : [...ABILITIES], amount: n }));
      if (item.bonusAbilityCheck && /\bability checks\b/.test(to)) e.checks = hit(n);
      const cls = /dcs? of your (\w+(?: and \w+)*) spells/.exec(to)?.[1].split(' and ');
      if (item.bonusSpellAttack && /spell attack rolls?/.test(to)) e.spellAttack = hit({ amount: n, cls: /the spell attack rolls and the saving/.test(to) ? cls : undefined });
      if (item.bonusSpellSaveDc && /(?:saving throw|spell save) dcs?\b/.test(to)) e.spellDc = hit({ amount: n, cls });
      if (/unarmed strikes/.test(to) && /attack (?:rolls )?and (?:the )?damage rolls/.test(to)) e.unarmed = hit(n);
    }
    if ((m = /your unarmed strikes[^.]* \+(\d) bonus to attack and damage rolls/.exec(s))) e.unarmed = hit(Number(m[1]));
    if (item.bonusSpellSaveDc && (m = /your spell save dc and spell attack bonus each increase by (\d)/.exec(s))) {
      e.spellDc = hit({ amount: Number(m[1]) });
      e.spellAttack = { amount: Number(m[1]) };
    }
    if (item.bonusSpellSaveDc && (m = /your spell sav(?:e|ing throw) dc increases by (\d)/.exec(s))) e.spellDc = hit({ amount: Number(m[1]) });
    if (item.bonusProficiencyBonus && (m = /your proficiency bonus increases by (\d)/.exec(s))) e.profBonus = hit(Number(m[1]));

    // "The bonus that the jewel confers to your AC increases to +2."
    if (e.ac && (m = /\bbonus [^.]*\byour (?:ac|armor class) increases to \+(\d)/.exec(s))) e.ac.amount = Number(m[1]);

    if (item.ability) {
      m = new RegExp(`your (${ABILITY})(?: score)? (?:is|changes to|becomes) (\\d+)?`).exec(s);
      const fixed = m && (Number(m[2]) || Number(item.ability.static?.[abilityOf(m[1])]));
      if (m && fixed && always(s, m)) {
        const ability = abilityOf(m[1]);
        // The later stages of a belt that grows stronger come after the first.
        e.setScores = [...e.setScores.filter((x) => x.ability !== ability), hit({ ability, score: Math.max(fixed, ...e.setScores.filter((x) => x.ability === ability).map((x) => x.score)) })];
      }
      m = new RegExp(`your (${ABILITY})(?: score)? increases by (\\d+), (?:to|as does your) (?:a )?maximum (?:of (\\d+)|for that score)`).exec(s);
      if (m && always(s, m)) e.addScores.push(hit({ ability: abilityOf(m[1]), amount: Number(m[2]), max: Number(m[3]) || 20 + Number(m[2]) }));
    }

    if (item.modifySpeed) {
      if ((m = /your (?:walking )?speed becomes (\d+) feet,? unless/.exec(s))) {
        e.speeds.walk = hit(Number(m[1]));
        e.heavyArmorOk = /isn't reduced [^.]*heavy armor/.test(s);
      }
      if ((m = /\b(fly|swim|climb|burrow)(?:m?ing)? speed (?:equal to your (?:walking )?speed|of (\d+) feet)/.exec(s)) && always(s, m)) e.speeds[MODES[m[1]]] = hit(m[2] ? Number(m[2]) : 'walk');
      if ((m = /your (?:walking )?speed (?:increases|is increased) by (\d+) feet/.exec(s)) && always(s, m)) e.speedBonus = hit(Number(m[1]));
    }

    const named = (list: any, re: RegExp): string[] => {
      const got = re.exec(s);
      if (!got || !always(s, got)) return [];
      return ((Array.isArray(list) ? list : []) as any[]).filter((x) => typeof x === 'string' && new RegExp(`\\b${x}\\b`).test(got[1]));
    };
    const resistance = /\b(?:you(?: also)? (?:have|gain)|whoever is attuned to [^,.]+ gains|it (?:also )?grants(?: you)?) (?:[^.]+ and )?resistance (?:to|against) (.+)/;
    const immunity = /\b(?:you(?: also)?(?:'re| are| have| gain)?(?: [^.]+ and)?(?: are)?|it (?:also )?grants you|makes its wearer) (?:immun(?:e|ity) to|can't be) (.+)/;
    for (const x of named(item.resist, resistance)) if (!e.resist.includes(x)) e.resist.push(hit(x));
    for (const x of named(item.immune, immunity)) if (!e.immune.includes(x)) e.immune.push(hit(x));
    for (const x of named(item.conditionImmune, immunity)) if (!e.conditionImmune.includes(x)) e.conditionImmune.push(hit(x));
  }
  return any ? e : null;
}

/** Can this character attune to it ("by a wizard")? What the data can't tell counts as yes. */
export function canAttune(item: Any, classes: string[], isCaster: boolean): boolean {
  const tags: Any[] | undefined = item.reqAttuneTags;
  if (!tags?.length) return true;
  return tags.some((t) => Object.entries(t).every(([k, v]) => (k === 'class' ? classes.includes(String(v).split('|')[0].toLowerCase()) : k === 'spellcasting' ? isCaster : true)));
}
