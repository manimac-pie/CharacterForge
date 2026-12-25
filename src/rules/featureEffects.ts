/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Hand-written effects for features whose rules exist only as book text and that
 * 5etools' Foundry data doesn't cover (or covers incorrectly for a character sheet).
 *
 * Each override uses the same shapes as the Foundry data:
 *   - entryData: proficiencies / expertise / resist / immune / conditionImmune / senses
 *       (plus expertiseInPickedSkills: [true] = Expertise in the skills this feature gave you;
 *       abilityToPickedSkills: 'int' = also add that modifier to them, minimum +1;
 *       insteadFrom: { skill, tool } = what you may take instead of a fixed proficiency you already have)
 *   - changes:   active-effect changes (see rules/foundry.ts), plus a few custom keys:
 *       custom.ac.bonus.armored        +N AC while wearing any armor (Defense)
 *       custom.ac.bonus.heavy          +N AC while wearing heavy armor (Soul of the Forge)
 *       custom.ac.mediumDexMax         Max DEX bonus in medium armor (Medium Armor Master)
 *       custom.saves.all               Proficiency in all saving throws
 *       custom.senses.darkvision.extend  { base, extra }: Darkvision `base` ft, or +`extra` ft if you already have it
 *     Ability changes accept an optional `cap` (e.g. Primal Champion's maximum of 24/25).
 * By default an override is added on top of the Foundry data; `replace: true` ignores the Foundry entry.
 *
 * Keys ignore the class source so subclasses reprinted for 2024 classes still match.
 */
import type { Any } from '../data/util';

export interface Override {
  replace?: boolean;
  entryData?: Any;
  changes?: Any[];
  /** The feature asks you to pick one of several named options, each with its own effect. */
  choose?: { label: string; options: Record<string, Override> };
}

const pick = (count: number, ...from: string[]) => [{ choose: { from, count } }];
const HEAVY_ARMOR: Override = { entryData: { armorProficiencies: [{ heavy: true }] } };
const HEAVY_AND_MARTIAL: Override = { entryData: { armorProficiencies: [{ heavy: true }], weaponProficiencies: [{ martial: true }] } };
const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];

/** Only asks for the damage type; the effect itself is book text. */
const ELEMENTAL_ADEPT: Override = { choose: { label: 'Choose a damage type', options: { Acid: {}, Cold: {}, Fire: {}, Lightning: {}, Thunder: {} } } };

const ac = (calc: string) => [{ key: 'system.attributes.ac.calc', mode: 'OVERRIDE', value: calc }];
const extendDarkvision = (base: number, extra: number) => [{ key: 'custom.senses.darkvision.extend', value: { base, extra } }];
const walkPlus = (n: number) => ({ key: 'system.attributes.movement.walk', mode: 'ADD', value: n });
const speedEqualsWalk = (mode: string) => ({ key: `system.attributes.movement.${mode}`, mode: 'UPGRADE', value: '@attributes.movement.walk' });
const abilityUp = (ab: string, n: number, cap: number) => ({ key: `system.abilities.${ab}.value`, mode: 'ADD', value: n, cap });

/** "name|className|level|source" */
export const CLASS_FEATURE_OVERRIDES: Record<string, Override> = {
  'unarmored defense|barbarian|1|phb': { changes: ac('unarmoredBarb') },
  'unarmored defense|barbarian|1|xphb': { changes: ac('unarmoredBarb') },
  'unarmored defense|monk|1|phb': { changes: ac('unarmoredMonk') },
  'unarmored defense|monk|1|xphb': { changes: ac('unarmoredMonk') },
  'primal champion|barbarian|20|phb': { replace: true, changes: [abilityUp('str', 4, 24), abilityUp('con', 4, 24)] },
  'primal champion|barbarian|20|xphb': { replace: true, changes: [abilityUp('str', 4, 25), abilityUp('con', 4, 25)] },
  'purity of body|monk|10|phb': { entryData: { immune: ['poison'], conditionImmune: ['poisoned', 'disease'] } },
  'diamond soul|monk|14|phb': { changes: [{ key: 'custom.saves.all' }] },
  'disciplined survivor|monk|14|xphb': { changes: [{ key: 'custom.saves.all' }] },
  // Tasha's Deft Explorer improvement at 6th level: Roving
  'deft explorer improvement|ranger|6|tce': { changes: [walkPlus(5), speedEqualsWalk('climb'), speedEqualsWalk('swim')] },
  // Foundry already adds the +10 speed; add the climb & swim speeds.
  'roving|ranger|6|xphb': { changes: [speedEqualsWalk('climb'), speedEqualsWalk('swim')] },
  'improved defense|warrior sidekick|10|tce': { changes: [{ key: 'system.attributes.ac.bonus', mode: 'ADD', value: 1 }] },
};

/** "name|className|subclassShortName|subclassSource|level|source" */
export const SUBCLASS_FEATURE_OVERRIDES: Record<string, Override> = {
  'unarmored defense|bard|dance|xphb|3|xphb': { changes: ac('unarmoredBard') },
  // "Your proficiency bonus is doubled for any ability check you make that uses either of those skills."
  'blessings of knowledge|cleric|knowledge|phb|1|phb': { entryData: { expertiseInPickedSkills: [true] } },
  'blessings of knowledge|cleric|knowledge|frhof|3|frhof': {
    entryData: {
      skillProficiencies: [{ choose: { from: ['arcana', 'history', 'nature', 'religion'], count: 2 } }],
      toolProficiencies: [{ anyArtisansTool: 1 }],
      expertiseInPickedSkills: [true],
    },
  },
  'unfettered mind|cleric|knowledge|frhof|6|frhof': { entryData: { savingThrowProficiencies: [{ int: true }] } },
  // Subclasses from other books that the Foundry data doesn't have
  "reanimator's skill set|artificer|reanimator|rhw|3|rhw": { entryData: { toolProficiencies: [{ "alchemist's supplies": true }], insteadFrom: { tool: ['anyArtisansTool'] } } },
  'primal lore|bard|moon|frhof|3|frhof': {
    entryData: { languageProficiencies: [{ druidic: true }], skillProficiencies: pick(1, 'animal handling', 'insight', 'medicine', 'nature', 'perception', 'survival') },
  },
  'channeler|bard|spirits|rhw|3|rhw': { entryData: { toolProficiencies: [{ 'playing cards': true }], additionalSpells: [{ known: { 3: ['guidance|xphb#c'] } }] } },
  'bonus proficiency|cleric|solidarity (psa)|psa|1|psa': HEAVY_ARMOR,
  'bonus proficiency|cleric|solidarity (psa)|psa|3|psa': HEAVY_ARMOR,
  'bonus proficiency|cleric|strength (psa)|psa|1|psa': HEAVY_ARMOR,
  'bonus proficiency|cleric|strength (psa)|psa|3|psa': HEAVY_ARMOR,
  'bonus proficiencies|cleric|zeal (psa)|psa|1|psa': HEAVY_AND_MARTIAL,
  'bonus proficiencies|cleric|zeal (psa)|psa|3|psa': HEAVY_AND_MARTIAL,
  'student of arcana|cleric|arcana|au|3|au': { entryData: { skillProficiencies: pick(1, 'arcana', 'history', 'insight', 'medicine', 'persuasion', 'religion') } },
  'arcane archer lore|fighter|arcane archer|au|3|au': {
    entryData: {
      skillProficiencies: [{ arcana: true, nature: true }],
      insteadFrom: { skill: ['acrobatics', 'animal handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'persuasion', 'survival'] },
    },
  },
  'knightly envoy|fighter|banneret|frhof|3|frhof': {
    entryData: { languageProficiencies: [{ any: 1 }], skillProficiencies: pick(1, 'insight', 'intimidation', 'performance', 'persuasion') },
  },
  'bonus proficiencies|monk|mystic brews|wow|3|wow': {
    entryData: {
      skillProficiencies: [{ performance: true }],
      toolProficiencies: [{ "brewer's supplies": true }],
      insteadFrom: { skill: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'], tool: [] },
    },
  },
  "genie's splendor|paladin|noble genies|frhof|3|frhof": {
    entryData: { skillProficiencies: pick(1, 'acrobatics', 'intimidation', 'performance', 'persuasion') },
    changes: ac('genie'),
  },
  'enchanting conversationalist|wizard|enchanter|au|3|au': { entryData: { skillProficiencies: pick(1, 'deception', 'intimidation', 'persuasion'), abilityToPickedSkills: 'int' } },
  'training in war and song|wizard|bladesinger|frhof|3|frhof': {
    entryData: {
      weaponProficiencies: [{ 'melee martial weapons without the two-handed or heavy property': true }],
      skillProficiencies: pick(1, 'acrobatics', 'athletics', 'performance', 'persuasion'),
    },
  },
  'avatar of battle|cleric|war|phb|17|phb': { entryData: { resist: ['nonmagical bludgeoning', 'nonmagical piercing', 'nonmagical slashing'] } },
  'avatar of battle|cleric|war|xphb|17|xphb': { entryData: { resist: ['bludgeoning', 'piercing', 'slashing'] } },
  'eyes of night|cleric|twilight|tce|1|tce': { entryData: { senses: [{ darkvision: 300 }] } },
  'soul of the forge|cleric|forge|xge|6|xge': { entryData: { resist: ['fire'] }, changes: [{ key: 'custom.ac.bonus.heavy', value: 1 }] },
  'implements of mercy|monk|mercy|xphb|3|xphb': { entryData: { skillProficiencies: [{ insight: true, medicine: true }], toolProficiencies: [{ 'herbalism kit': true }] } },
  'darkvision|monk|shadow|xphb|3|xphb': { changes: extendDarkvision(60, 60) },
  'aura of warding|paladin|ancients|phb|7|phb': { entryData: { resist: ['damage from spells'] } },
  'aura of warding|paladin|ancients|xphb|7|xphb': { entryData: { resist: ['necrotic', 'psychic', 'radiant'] } },
  'aura of alacrity|paladin|glory|tce|7|tce': { changes: [walkPlus(10)] },
  'dread ambusher|ranger|gloom stalker|xge|3|xge': { changes: [{ key: 'system.attributes.init.bonus', mode: 'ADD', value: '@abilities.wis.mod' }] },
  'umbral sight|ranger|gloom stalker|xge|3|xge': { changes: extendDarkvision(60, 30) },
  'umbral sight|ranger|gloom stalker|xphb|3|xphb': { changes: extendDarkvision(60, 60) },
  'eyes of the dark|sorcerer|shadow|xge|1|xge': { entryData: { senses: [{ darkvision: 120 }] } },
  'beguiling defenses|warlock|archfey|xphb|10|xphb': { entryData: { conditionImmune: ['charmed'] } },
  'psychic defenses|sorcerer|aberrant mind|tce|6|tce': { entryData: { resist: ['psychic'] } },
  // Chosen after each rest; the sheet shows your current choice.
  'fiendish resilience|warlock|fiend|phb|10|phb': { entryData: { resist: [{ choose: { from: DAMAGE_TYPES } }] } },
  // Storm Soul options (picked through the feature's options)
  'desert|barbarian|storm herald|xge|6|xge': { entryData: { resist: ['fire'] } },
  'sea|barbarian|storm herald|xge|6|xge': { entryData: { resist: ['lightning'] }, changes: [{ key: 'system.attributes.movement.swim', mode: 'UPGRADE', value: 30 }] },
  'tundra|barbarian|storm herald|xge|6|xge': { entryData: { resist: ['cold'] } },
  // Named paragraphs, not an options block: offer them as a choice.
  'aspect of the wilds|barbarian|wild heart|xphb|6|xphb': {
    choose: {
      label: 'Choose an Aspect of the Wilds option',
      options: {
        Owl: { changes: extendDarkvision(60, 60) },
        Panther: { changes: [speedEqualsWalk('climb')] },
        Salmon: { changes: [speedEqualsWalk('swim')] },
      },
    },
  },
};

/** "name|source" */
export const FEAT_OVERRIDES: Record<string, Override> = {
  // The Defense fighting style only applies while wearing armor.
  'defense|xphb': { replace: true, changes: [{ key: 'custom.ac.bonus.armored', value: 1 }] },
  'medium armor master|phb': { replace: true, changes: [{ key: 'custom.ac.mediumDexMax', value: 3 }] },
  'medium armor master|xphb': { replace: true, changes: [{ key: 'custom.ac.mediumDexMax', value: 3 }] },
  'dragon hide|xge': { changes: ac('draconic') },
  'elemental adept|phb': ELEMENTAL_ADEPT,
  'elemental adept|xphb': ELEMENTAL_ADEPT,
};

/** "name|source" */
export const OPTIONAL_FEATURE_OVERRIDES: Record<string, Override> = {
  'defense|phb': { replace: true, changes: [{ key: 'custom.ac.bonus.armored', value: 1 }] },
};

export function classOverrideKey(name: string, className: string, level: number, source: string): string {
  return [name, className, level, source].join('|').toLowerCase();
}

export function subclassOverrideKey(name: string, className: string, scShort: string, scSource: string, level: number, source: string): string {
  return [name, className, scShort, scSource, level, source].join('|').toLowerCase();
}

/** Combines a Foundry entry with an override into one entry `applyFoundry` understands. */
export function withOverride(foundry: Any | undefined, ov: Override | undefined, name: string): Any | undefined {
  if (!ov) return foundry;
  const own = { transfer: true, changes: ov.changes ?? [] };
  if (ov.replace || !foundry) return { name: foundry?.name ?? name, entryData: ov.entryData, effects: [own], _choose: ov.choose };
  const entryData: Any = { ...(foundry.entryData ?? {}) };
  for (const [k, v] of Object.entries(ov.entryData ?? {})) entryData[k] = [...(entryData[k] ?? []), ...(v as any[])];
  return { ...foundry, isIgnored: false, entryData, effects: [...(foundry.effects ?? []), own], _choose: ov.choose };
}
