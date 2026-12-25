import type { Ability, Any } from '../data/util';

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
  kind?: 'ability' | 'skill' | 'tool' | 'language' | 'feat' | 'optfeature' | 'spell' | 'alt' | 'generic' | 'item';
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
}

export interface Grants {
  abilityBonus: AbilityBonus[];
  skills: Set<string>;
  expertise: Set<string>;
  /** Skills that also add another ability's modifier, minimum +1 (Enchanting Conversationalist). */
  skillBonus: { skill: string; ability: Ability }[];
  tools: Set<string>;
  languages: Set<string>;
  weapons: Set<string>;
  armor: Set<string>;
  saves: Set<Ability>;
  resist: Set<string>;
  feats: { ref: string; from: string }[];
  features: FeatureEntry[];
  alwaysSpells: AlwaysSpell[];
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
  acCalcs: Set<string>;
  acBonus: number;
  hpFlat: number;
  hpPerLevel: number;
  initBonus: number;
  /** +AC while wearing any armor / heavy armor (Defense, Soul of the Forge). */
  acBonusArmored: number;
  acBonusHeavy: number;
  /** What gives those bonuses, to say what the armor class is made of. */
  acBonusFrom: { from: string; while: 'always' | 'armored' | 'heavy' }[];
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
    tools: new Set(),
    languages: new Set(),
    weapons: new Set(),
    armor: new Set(),
    saves: new Set(),
    resist: new Set(),
    feats: [],
    features: [],
    alwaysSpells: [],
    bookSpells: [],
    optionalFeatures: [],
    notes: [],
    immune: new Set(),
    conditionImmune: new Set(),
    senses: {},
    speedBonus: 0,
    speeds: {},
    acCalcs: new Set(),
    acBonus: 0,
    hpFlat: 0,
    hpPerLevel: 0,
    initBonus: 0,
    acBonusArmored: 0,
    acBonusHeavy: 0,
    acBonusFrom: [],
    mediumDexMax: 2,
    darkvisionExtend: [],
    weaponMasteries: [],
    applied: [],
  };
}
