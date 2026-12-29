import type { Ability, Any } from '../data/util';
import type { NaturalArmor, Strike } from './speciesText';

export type StepId = 'species' | 'class' | 'background' | 'abilities' | 'spells' | 'equipment' | 'details';

export interface Option {
  value: string;
  label: string;
  detail?: string;
  disabled?: boolean;
  /** Can't be picked and isn't worth listing (Expertise in a skill you aren't proficient in). */
  hidden?: boolean;
  /** Set on a pick that breaks a rule (shown at the choice; the choice doesn't count as finished). */
  problem?: string;
  /** 5etools entity, used to show description. */
  entity?: Any;
  /** A way to increase ability scores (+2 to one / +1 to two): what picking it leads to, so both can be shown as one choice. */
  increase?: AbilityIncrease;
  /** A homebrew spell whose book names no class that has it, so every spellcaster may choose it. */
  noClassList?: boolean;
}

export interface AbilityIncrease {
  /** Id of the choice that holds the picked abilities. */
  id: string;
  /** Amount granted to the 1st, 2nd, … pick. */
  weights: number[];
  from: string[];
  /** Every listed ability gets the same bonus: nothing left to pick. */
  all?: boolean;
}

export interface ChoiceSpec {
  id: string;
  step: StepId;
  /** Heading the choice is grouped under, e.g. "Fighter 1" or "Species". */
  section: string;
  label: string;
  options: Option[];
  count: number;
  /** For weighted ability picks: amount granted to the 1st, 2nd, … pick. */
  weights?: number[];
  /** Picks must be distinct (default true). */
  distinct?: boolean;
  /** Optional choices never show up as "to do". */
  optional?: boolean;
  /** Proficiency category of the options, used to flag duplicates ('mixed' = values prefixed "skill:" / "tool:" / "lang:"). */
  profCat?: 'skill' | 'tool' | 'language' | 'save' | 'expertise' | 'mixed';
  /** Picking a skill you're already proficient in gives Expertise in it (Keen Mind, Observant). The feature's name. */
  upgrade?: string;
  /** What's picked also gets Expertise (Blessings of Knowledge), so a skill you already have is worth picking. */
  doubles?: boolean;
  kind?: 'ability' | 'skill' | 'tool' | 'language' | 'feat' | 'optfeature' | 'spell' | 'alt' | 'generic' | 'item' | 'beast';
}

/** Picks a choice needs to be complete: its count, or fewer when not enough options can still be picked (the rest are greyed out). */
export function picksNeeded(spec: ChoiceSpec): number {
  return Math.min(spec.count, spec.options.filter((o) => !o.disabled).length);
}

export interface FeatureEntry {
  name: string;
  source: string; // display label: "Fighter 3", "Species", "Feat"
  entries?: unknown[];
  level?: number;
  /** What was picked for a feature ("Hunter's Prey: Horde Breaker"): on the class page it shows inside that choice. */
  pick?: boolean;
}

export interface AbilityBonus {
  ability: Ability;
  amount: number;
  from: string;
  cap?: number;
}

export interface AlwaysSpell {
  ref: string;
  from: string;
  note?: string;
  /** What it's cast with; more than one when the player picks (Intelligence, Wisdom or Charisma). */
  abilities?: Ability[];
  /** The class it counts as a spell of. */
  cls?: string;
}

/** What you must not be wearing for a benefit to apply: anything (armor or a shield), medium or heavy armor, heavy armor. */
export type Unless = 'any' | 'medium' | 'heavy';

/** When an armor class bonus counts. */
export type AcWhile = 'always' | 'armored' | 'heavy' | 'notHeavy' | 'unarmored' | 'noShield';

/** Damage added to cantrips (Potent Spellcasting, Elemental Affinity). */
export interface CantripBonus {
  ability: Ability;
  /** Only that class's cantrips. */
  cls?: string;
  /** Only this kind of damage. */
  types?: string[];
  schools?: string[];
  /** The least it adds. */
  min?: number;
}

export interface Grants {
  abilityBonus: AbilityBonus[];
  skills: Set<string>;
  expertise: Set<string>;
  /** Skills that also add another ability's modifier, at least +1 unless `min` says otherwise (Enchanting Conversationalist). */
  skillBonus: { skill: string; ability: Ability; min?: number }[];
  /** Saving throws that also add an ability's modifier (Aura of Protection: all of them). */
  saveBonus: { saves: Ability[]; ability: Ability; min?: number }[];
  tools: Set<string>;
  languages: Set<string>;
  weapons: Set<string>;
  armor: Set<string>;
  saves: Set<Ability>;
  resist: Set<string>;
  /** Resistances that depend on what you wear (Saint of Forge and Fire). */
  resistWhile: { types: string[]; while: AcWhile }[];
  feats: { ref: string; from: string }[];
  features: FeatureEntry[];
  alwaysSpells: AlwaysSpell[];
  /** Spells you can cast so many times between rests without a spell slot: each of them, or one of them. */
  freeCasts: { refs: string[]; each: boolean; count: string; rest: 'long' | 'short'; from: string }[];
  /** Free additions to a class's spellbook (2024 Wizard subclasses' Savant), by class ref. */
  bookSpells: { cls: string; ref: string }[];
  optionalFeatures: { ref: string; from: string }[];
  notes: string[];
  /** From 5etools' Foundry data (passive active effects / entryData). */
  immune: Set<string>;
  conditionImmune: Set<string>;
  senses: Record<string, number>;
  speedBonus: number;
  /** Extra movement modes: number of feet, or 'walk' (equal to walking speed). */
  speeds: Record<string, number | 'walk'>;
  /** Speed that depends on what you wear (Unarmored Movement, Fast Movement); 'walk' adds to it, the rest are other modes. */
  speedUnless: { mode: string; amount: number | 'walk'; unless: Unless }[];
  /** Speeds you have only in some places (Stormborn: flying outdoors). */
  speedWhere: { mode: string; amount: number | 'walk'; where: string }[];
  /** Heavy armor never slows you (2014 dwarves). */
  heavyArmorOk: boolean;
  /** Unarmored formulas (AC_CALCS), with what gives each. */
  acCalcs: Map<string, string>;
  /** Natural armor, by the trait that gives it. */
  naturalArmor: (NaturalArmor & { from: string })[];
  /** Claws, horns, a bite. */
  strikes: Strike[];
  /** Weapons a feature makes (an Armorer's Thunder Gauntlets), in the shape of the books' items. */
  madeWeapons: Any[];
  /** Added to every attack roll (Warrior Sidekick's Attacker). */
  attackBonus: number;
  /** Additions to armor class, and what gives them, to say what it's made of. */
  acBonuses: { from: string; amount: number; while: AcWhile }[];
  /** The size a species has at this level when it grows (Verdan): its code. */
  size?: string;
  hpFlat: number;
  hpPerLevel: number;
  initBonus: number;
  /** Your proficiency bonus counts for initiative (Harengon). */
  initProf: boolean;
  /** Half your proficiency bonus, rounded up, on Strength, Dexterity and Constitution checks without it (2014 Champion). */
  halfProfAthlete: boolean;
  /** Added to passive Perception alone (2014 Observant). */
  passivePerception: number;
  cantripBonus: CantripBonus[];
  /** Kinds of weapons that count as monk weapons (Kensei), lower case. */
  monkWeapons: Set<string>;
  /** Max DEX bonus to AC in medium armor (Medium Armor Master: 3). */
  mediumDexMax: number;
  /** "Darkvision X ft, or +Y ft if you already have it." */
  darkvisionExtend: { base: number; extra: number }[];
  /** Weapon masteries chosen (2024): weapon ref + its mastery property. */
  weaponMasteries: { weapon: string; weaponName: string; mastery: string }[];
  /** Human-readable list of automatic effects that were applied, for display. */
  applied: { from: string; text: string }[];
}

export function emptyGrants(): Grants {
  return {
    abilityBonus: [],
    skills: new Set(),
    expertise: new Set(),
    skillBonus: [],
    saveBonus: [],
    tools: new Set(),
    languages: new Set(),
    weapons: new Set(),
    armor: new Set(),
    saves: new Set(),
    resist: new Set(),
    resistWhile: [],
    feats: [],
    features: [],
    alwaysSpells: [],
    freeCasts: [],
    bookSpells: [],
    optionalFeatures: [],
    notes: [],
    immune: new Set(),
    conditionImmune: new Set(),
    senses: {},
    speedBonus: 0,
    speeds: {},
    speedUnless: [],
    speedWhere: [],
    heavyArmorOk: false,
    acCalcs: new Map(),
    naturalArmor: [],
    strikes: [],
    madeWeapons: [],
    attackBonus: 0,
    acBonuses: [],
    hpFlat: 0,
    hpPerLevel: 0,
    initBonus: 0,
    initProf: false,
    halfProfAthlete: false,
    passivePerception: 0,
    cantripBonus: [],
    monkWeapons: new Set(),
    mediumDexMax: 2,
    darkvisionExtend: [],
    weaponMasteries: [],
    applied: [],
  };
}
