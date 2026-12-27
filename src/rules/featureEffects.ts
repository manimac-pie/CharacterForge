/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Hand-written effects for features whose rules exist only as book text and that
 * 5etools' Foundry data doesn't cover (or covers incorrectly for a character sheet).
 *
 * Each override uses the same shapes as the Foundry data:
 *   - entryData: proficiencies / expertise / resist / immune / conditionImmune / senses
 *       (plus expertiseInPickedSkills: [true] = Expertise in the skills this feature gave you;
 *       abilityToPickedSkills: 'int' = also add that modifier to them, minimum +1;
 *       insteadFrom: { skill, tool, language } = what you may take instead of a fixed proficiency you already have;
 *       weaponKinds = kinds of weapons to pick and be proficient with, see WeaponPick)
 *   - changes:   active-effect changes (see rules/foundry.ts), plus a few custom keys:
 *       custom.ac.bonus.armored        +N AC while wearing any armor (Defense)
 *       custom.ac.bonus.heavy          +N AC while wearing heavy armor (Soul of the Forge)
 *       custom.ac.bonus.notHeavy       +N AC while not wearing heavy armor (Carapace)
 *       custom.ac.natural              { base, abilities }: natural armor (AC of base + those modifiers)
 *       custom.ac.mediumDexMax         Max DEX bonus in medium armor (Medium Armor Master)
 *       custom.saves.all               Proficiency in all saving throws
 *       custom.senses.darkvision.extend  { base, extra }: Darkvision `base` ft, or +`extra` ft if you already have it
 *       custom.resist.heavy            damage types you resist while wearing heavy armor (Saint of Forge and Fire)
 *       custom.saves.bonus             { ability, saves?, min? }: saving throws also add that modifier (all of them, or `saves`)
 *       custom.skills.bonus            { skills, ability, min? }: these skills also add that modifier
 *       custom.checks.athlete          Half the proficiency bonus, rounded up, on STR, DEX and CON checks without it
 *       custom.init.proficient         Initiative adds the proficiency bonus
 *       custom.passive.perception      +N to passive Perception alone
 *       custom.cantrips.bonus          { ability, types?, schools?, min?, anySpell?, fromLevel? }: added to a cantrip's damage
 *                                      (the class's own cantrips, or any with `anySpell`; from that class level on)
 *       custom.strike                  { name, dice, types }: a natural weapon
 *       custom.weapon                  a weapon the feature makes, shaped like the books' items, plus `useAbility` (instead of
 *                                      STR or DEX, if better), `attackNote`, and `later`: [class level, what changes from then on]
 *       custom.attack.bonus            +N on every attack roll
 *     Ability changes accept an optional `cap` (e.g. Primal Champion's maximum of 24/25), speed changes an optional
 *     `unless` ('any' | 'medium' | 'heavy'): what you must not be wearing, or `where`: the only place you have it ("outdoors").
 * By default an override is added on top of the Foundry data; `replace: true` ignores the Foundry entry.
 *
 * Keys ignore the class source so subclasses reprinted for 2024 classes still match.
 */
import type { Any } from '../data/util';

export interface Pick {
  label: string;
  options: Record<string, Override>;
  /** Asked from this level on (the class's, or the character's for a species). */
  level?: number;
  /** Asked only of who has this feature (an improvement of it may improve more than one). */
  needs?: string;
  /** The feature the pick belongs to, when that isn't the one that asks: "Favored Enemy" for its improvements. */
  as?: string;
  /** Picks of one group can't repeat each other, whichever feature asks… */
  group?: string;
  /** …apart from this option. */
  again?: string;
  /** What the feature's text says under an option's name isn't about the option (it only recommends spells). */
  noText?: boolean;
}

export interface Override {
  replace?: boolean;
  /** What an option comes down to, beside its name. */
  detail?: string;
  entryData?: Any;
  /** `entryData` counts only for who has this feature. */
  entryNeeds?: string;
  changes?: Any[];
  /** The feature asks you to pick one of several named options, each with its own effect. A later pick can't repeat an earlier one. */
  choose?: Pick | Pick[];
  /** What the feature gives again at a later level. */
  later?: { level: number; entryData: Any }[];
  /** Follows what's picked for the subclass's spells (the Genie's kind, the Circle of the Land's land), by its name. */
  bySpellOption?: Record<string, Override>;
}

/** Kinds of weapons to pick, and be proficient with from then on. */
export interface WeaponPick {
  label: string;
  count: number;
  /** Asked at this class level, beside that level's features. */
  level?: number;
  kind?: 'melee' | 'ranged';
  /** Property codes it can't have ("H" heavy, "2H" two-handed). */
  without?: string[];
  /** Allowed even so, lower case. */
  also?: string[];
  /** They count as monk weapons. */
  monk?: boolean;
}

const pick = (count: number, ...from: string[]) => [{ choose: { from, count } }];
const HEAVY_ARMOR: Override = { entryData: { armorProficiencies: [{ heavy: true }] } };
const HEAVY_AND_MARTIAL: Override = { entryData: { armorProficiencies: [{ heavy: true }], weaponProficiencies: [{ martial: true }] } };
const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];

/** Only asks for the damage type; the effect itself is book text. */
const ELEMENTAL_ADEPT: Override = { choose: { label: 'Choose a damage type', options: { Acid: {}, Cold: {}, Fire: {}, Lightning: {}, Thunder: {} } } };

const ac = (calc: string) => [{ key: 'system.attributes.ac.calc', mode: 'OVERRIDE', value: calc }];
const extendDarkvision = (base: number, extra: number) => [{ key: 'custom.senses.darkvision.extend', value: { base, extra } }];
const walkPlus = (n: number, unless?: 'any' | 'medium' | 'heavy') => ({ key: 'system.attributes.movement.walk', mode: 'ADD', value: n, unless });
/** "+your Wisdom modifier to the damage of any cleric cantrip" */
const cantripPlus = (ability: string, more: Any = {}) => ({ key: 'custom.cantrips.bonus', value: { ability, ...more } });
const skillsPlus = (ability: string, min: number, ...skills: string[]) => ({ key: 'custom.skills.bonus', value: { ability, min, skills } });
const savesPlus = (ability: string, min: number, saves?: string[]) => ({ key: 'custom.saves.bonus', value: { ability, min, saves } });
const initPlus = (ability: string) => ({ key: 'system.attributes.init.bonus', mode: 'ADD', value: `max(0, @abilities.${ability}.mod)` });
const strike = (name: string, dice: string, ...types: string[]) => ({ key: 'custom.strike', value: { name, dice, types } });
const INIT_PROFICIENT = { key: 'custom.init.proficient' };
const resist = (...types: string[]): Override => ({ entryData: { resist: types } });
const NONMAGICAL = ['nonmagical bludgeoning', 'nonmagical piercing', 'nonmagical slashing'];
const NONMAGICAL_BPS: Override = resist(...NONMAGICAL);
const AURA_OF_PROTECTION: Override = { changes: [savesPlus('cha', 1)] };
const FRIGHTENED: Override = { entryData: { conditionImmune: ['frightened'] } };
const CHARMED: Override = { entryData: { conditionImmune: ['charmed'] } };
const POTENT_SPELLCASTING: Override = { changes: [cantripPlus('wis')] };
const FAST_MOVEMENT: Override = { replace: true, changes: [walkPlus(10, 'heavy')] };
const UNARMORED_MOVEMENT: Override = { replace: true, changes: [{ key: 'system.attributes.movement.walk', mode: 'ADD', value: '@scale.monk.unarmored-movement', unless: 'any' }] };
/** "Whenever you make a Charisma check, you gain a bonus to the check equal to your Wisdom modifier (minimum of +1)." */
const FEY_GLAMOUR: Override = { changes: [skillsPlus('wis', 1, 'deception', 'intimidation', 'performance', 'persuasion')] };
const ALCHEMY = (...types: string[]): Override => ({ changes: [cantripPlus('int', { types, min: 1 })] });
const RADIANT_SOUL: Override = { changes: [cantripPlus('cha', { types: ['radiant', 'fire'], anySpell: true })] };

/** The dragons a 2014 Draconic Bloodline sorcerer can descend from. Elemental Affinity (6th level) follows the damage type. */
const DRAGONS: Record<string, string> = { Black: 'acid', Blue: 'lightning', Brass: 'fire', Bronze: 'lightning', Copper: 'acid', Gold: 'fire', Green: 'poison', Red: 'fire', Silver: 'cold', White: 'cold' };
const capital = (x: string) => x[0].toUpperCase() + x.slice(1);
const DRAGON_ANCESTOR: Override = {
  choose: {
    label: 'Choose your dragon ancestor',
    options: Object.fromEntries(Object.entries(DRAGONS).map(([d, type]) => [`${d} (${capital(type)})`, { changes: [cantripPlus('cha', { types: [type], anySpell: true, fromLevel: 6 })] }])),
  },
};
const ELEMENTAL_AFFINITY: Override = {
  choose: {
    label: 'Choose a damage type',
    options: Object.fromEntries(['acid', 'cold', 'fire', 'lightning', 'poison'].map((type) => [capital(type), { entryData: { resist: [type] }, changes: [cantripPlus('cha', { types: [type], anySpell: true })] }])),
  },
};
/** "(a) … Resistance to one type of damage and the ability to cast a cantrip" */
const DEAD_THREE = (type: string, cantrip: string): Override => ({ entryData: { resist: [type], additionalSpells: [{ ability: 'int', known: { _: [`${cantrip}|xphb#c`] } }] } });
const plain = (...names: string[]): Record<string, Override> => Object.fromEntries(names.map((n) => [n, {}]));

/** 2014 rangers: "Choose a type of favored enemy… Alternatively, you can select two races of humanoid (such as gnolls and orcs)". */
const HUMANOID_RACES = plain('Aarakocra', 'Bugbears', 'Bullywugs', 'Dragonborn', 'Drow', 'Dwarves', 'Elves', 'Githyanki', 'Githzerai', 'Gnolls', 'Gnomes', 'Goblins', 'Grimlocks', 'Half-elves', 'Half-orcs', 'Halflings', 'Hobgoblins', 'Humans', 'Kenku', 'Kobolds', 'Kuo-toa', 'Lizardfolk', 'Merfolk', 'Orcs', 'Quaggoths', 'Sahuagin', 'Thri-kreen', 'Tieflings', 'Troglodytes', 'Yuan-ti');
const TWO_HUMANOIDS = 'Humanoids (two races)';
const HUMANOID: Pick = { label: 'Choose a race of humanoid', as: 'Favored Enemy', group: 'humanoid', options: HUMANOID_RACES };
const FAVORED_ENEMY: Pick = {
  label: 'Choose a favored enemy',
  needs: 'Favored Enemy',
  as: 'Favored Enemy',
  group: 'enemy',
  again: TWO_HUMANOIDS,
  options: {
    ...plain('Aberrations', 'Beasts', 'Celestials', 'Constructs', 'Dragons', 'Elementals', 'Fey', 'Fiends', 'Giants', 'Monstrosities', 'Oozes', 'Plants', 'Undead'),
    [TWO_HUMANOIDS]: { choose: [HUMANOID, { ...HUMANOID, label: 'Choose a second race of humanoid' }] },
  },
};
const FAVORED_TERRAIN: Pick = {
  label: 'Choose a favored terrain',
  needs: 'Natural Explorer',
  as: 'Natural Explorer',
  group: 'terrain',
  options: plain('Arctic', 'Coast', 'Desert', 'Forest', 'Grassland', 'Mountain', 'Swamp', 'Underdark'),
};

/** An Armorer's special weapon: "you can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls". */
const armorWeapon = (name: string, die: string, type: string, more: Any = {}) => ({ key: 'custom.weapon', value: { name, type: 'M', dmg1: die, dmgType: type, useAbility: 'int', ...more } });
const LAUNCHER = { type: 'R', range: '90/300', attackNote: '+1d6 lightning once a turn' };
/** 2024: +1 at 9th level (Improved Arsenal), a bigger die at 15th (Perfected Armor). */
const better = (die: string) => ({ later: [[9, { bonusWeapon: 1 }], [15, { dmg1: die }]] });

/** The Spellcaster Sidekick's roles: whose spells it learns, and what it casts them with. */
export const SIDEKICK_ROLES: Record<string, { lists: string; ability: string }> = {
  Mage: { lists: 'Wizard', ability: 'int' },
  Healer: { lists: 'Cleric;Druid', ability: 'wis' },
  Prodigy: { lists: 'Bard;Warlock', ability: 'cha' },
};
const NO_HEAVY_OR_SPECIAL = ['H', 'S'];
const naturalArmor = (base: number, ...abilities: string[]) => ({ key: 'custom.ac.natural', value: { base, abilities } });
const speedEqualsWalk = (mode: string) => ({ key: `system.attributes.movement.${mode}`, mode: 'UPGRADE', value: '@attributes.movement.walk' });
const abilityUp = (ab: string, n: number, cap: number) => ({ key: `system.abilities.${ab}.value`, mode: 'ADD', value: n, cap });

/** "name|className|level|source" */
export const CLASS_FEATURE_OVERRIDES: Record<string, Override> = {
  'unarmored defense|barbarian|1|phb': { changes: ac('unarmoredBarb') },
  'unarmored defense|barbarian|1|xphb': { changes: ac('unarmoredBarb') },
  'unarmored defense|monk|1|phb': { changes: ac('unarmoredMonk') },
  'unarmored defense|monk|1|xphb': { changes: ac('unarmoredMonk') },
  'favored enemy|ranger|1|phb': { choose: FAVORED_ENEMY },
  'natural explorer|ranger|1|phb': { choose: FAVORED_TERRAIN },
  'favored enemy and natural explorer improvements|ranger|6|phb': { entryNeeds: 'Favored Enemy', choose: [{ ...FAVORED_ENEMY, label: 'Choose another favored enemy' }, { ...FAVORED_TERRAIN, label: 'Choose another favored terrain' }] },
  'natural explorer improvement|ranger|10|phb': { choose: { ...FAVORED_TERRAIN, label: 'Choose another favored terrain' } },
  'favored enemy improvement|ranger|14|phb': { choose: { ...FAVORED_ENEMY, label: 'Choose another favored enemy' } },
  // "When you reach 3rd level and again at 10th level, you gain proficiency in one skill"
  'primal knowledge|barbarian|3|tce': { later: [{ level: 10, entryData: { skillProficiencies: [{ choose: { from: ['animal handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'] } }] } }] },
  'primal champion|barbarian|20|phb': { replace: true, changes: [abilityUp('str', 4, 24), abilityUp('con', 4, 24)] },
  'primal champion|barbarian|20|xphb': { replace: true, changes: [abilityUp('str', 4, 25), abilityUp('con', 4, 25)] },
  'body and mind|monk|20|xphb': { replace: true, changes: [abilityUp('dex', 4, 25), abilityUp('wis', 4, 25)] },
  // "You know Thieves' Cant and one other language of your choice"
  "thieves' cant|rogue|1|xphb": { entryData: { languageProficiencies: [{ any: 1 }] } },
  'purity of body|monk|10|phb': { entryData: { immune: ['poison'], conditionImmune: ['poisoned', 'disease'] } },
  'diamond soul|monk|14|phb': { changes: [{ key: 'custom.saves.all' }] },
  'disciplined survivor|monk|14|xphb': { changes: [{ key: 'custom.saves.all' }] },
  // Tasha's Deft Explorer improvement at 6th level: Roving
  'deft explorer improvement|ranger|6|tce': { changes: [walkPlus(5), speedEqualsWalk('climb'), speedEqualsWalk('swim')] },
  'roving|ranger|6|xphb': { replace: true, changes: [walkPlus(10, 'heavy'), speedEqualsWalk('climb'), speedEqualsWalk('swim')] },
  'fast movement|barbarian|5|phb': FAST_MOVEMENT,
  'fast movement|barbarian|5|xphb': FAST_MOVEMENT,
  'unarmored movement|monk|2|phb': UNARMORED_MOVEMENT,
  'unarmored movement|monk|2|xphb': UNARMORED_MOVEMENT,
  'aura of protection|paladin|6|phb': AURA_OF_PROTECTION,
  'aura of protection|paladin|6|xphb': AURA_OF_PROTECTION,
  'aura of courage|paladin|10|phb': FRIGHTENED,
  'aura of courage|paladin|10|xphb': FRIGHTENED,
  // Options of Divine Order, Primal Order, Blessed Strikes and Elemental Fury
  'thaumaturge|cleric|1|xphb': { changes: [skillsPlus('wis', 1, 'arcana', 'religion')] },
  'magician|druid|1|xphb': { changes: [skillsPlus('wis', 1, 'arcana', 'nature')] },
  'potent spellcasting|cleric|7|xphb': POTENT_SPELLCASTING,
  'potent spellcasting|druid|7|xphb': POTENT_SPELLCASTING,
  // Taking Primal Awareness is the choice (instead of Primeval Awareness); what's left are its spells.
  'primal awareness|ranger|3|tce': {
    replace: true,
    entryData: {
      additionalSpells: [
        {
          prepared: {
            3: { daily: { 1: ['speak with animals'] } },
            5: { daily: { 1: ['beast sense'] } },
            9: { daily: { 1: ['speak with plants'] } },
            13: { daily: { 1: ['locate creature'] } },
            17: { daily: { 1: ['commune with nature'] } },
          },
        },
      ],
    },
  },
  // "…if it is a humanoid", which a character is
  'bonus proficiencies|warrior sidekick|1|tce': { entryData: { weaponProficiencies: [{ simple: true, martial: true }], armorProficiencies: [{ light: true, medium: true, heavy: true, shield: true }] } },
  'bonus proficiencies|expert sidekick|1|tce': { entryData: { weaponProficiencies: [{ simple: true }], toolProficiencies: [{ any: 2 }] } },
  'bonus proficiencies|spellcaster sidekick|1|tce': { entryData: { weaponProficiencies: [{ simple: true }] } },
  'martial role|warrior sidekick|1|tce': { choose: { label: 'Choose a role', options: { Attacker: { changes: [{ key: 'custom.attack.bonus', value: 2 }] }, Defender: {} } } },
  'sharp mind|expert sidekick|18|tce': { entryData: { savingThrowProficiencies: pick(1, 'int', 'wis', 'cha') } },
  // Potent Cantrips (6th level): "its spellcasting ability modifier to the damage it deals with any cantrip"
  'spellcasting|spellcaster sidekick|1|tce': {
    choose: {
      label: "Choose the spellcaster's role",
      noText: true,
      options: Object.fromEntries(
        Object.entries(SIDEKICK_ROLES).map(([role, r]) => [role, { detail: `${r.lists.replace(';', ' and ')} spells, ${r.ability.toUpperCase()}`, changes: [cantripPlus(r.ability, { anySpell: true, fromLevel: 6 })] }]),
      ),
    },
  },
  'empowered spells|spellcaster sidekick|14|tce': { choose: { label: 'Choose a school of magic', options: plain('Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation') } },
  'improved spectral sight|demon hunter|18|wow': { entryData: { senses: [{ truesight: 30 }] } },
  'improved defense|warrior sidekick|10|tce': { changes: [{ key: 'system.attributes.ac.bonus', mode: 'ADD', value: 1 }] },
};

/** "name|className|subclassShortName|subclassSource|level|source" */
export const SUBCLASS_FEATURE_OVERRIDES: Record<string, Override> = {
  'unarmored defense|bard|dance|xphb|3|xphb': { changes: ac('dance') },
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
  'bonus proficiency|cleric|strength (psa)|psa|1|psa': HEAVY_ARMOR,
  'bonus proficiencies|cleric|zeal (psa)|psa|1|psa': HEAVY_AND_MARTIAL,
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
  'avatar of battle|cleric|war|phb|17|phb': NONMAGICAL_BPS,
  'avatar of battle|cleric|strength (psa)|psa|17|psa': NONMAGICAL_BPS,
  'supernatural resistance|paladin|oathbreaker|dmg|15|dmg': NONMAGICAL_BPS,
  'avatar of battle|cleric|war|xphb|17|xphb': resist('bludgeoning', 'piercing', 'slashing'),
  ...Object.fromEntries(['knowledge|phb', 'light|phb', 'ambition (psa)|psa', 'arcana|scag', 'peace|tce', 'grave|xge'].map((x) => [`potent spellcasting|cleric|${x}|8|${x.split('|')[1]}`, POTENT_SPELLCASTING])),
  'bonus proficiency|cleric|death|dmg|1|dmg': { entryData: { weaponProficiencies: [{ martial: true }] } },
  'aura of devotion|paladin|devotion|phb|7|phb': CHARMED,
  'aura of devotion|paladin|devotion|xphb|7|xphb': CHARMED,
  'aura of the sentinel|paladin|watchers|tce|7|tce': { changes: [INIT_PROFICIENT] },
  // "At the start of each of your turns, you can change the damage type"; the sheet shows your current choice.
  'aura of elemental shielding|paladin|noble genies|frhof|7|frhof': { entryData: { resist: [{ choose: { from: ['acid', 'cold', 'fire', 'lightning', 'thunder'] } }] } },
  'rakish audacity|rogue|swashbuckler|xge|3|xge': { changes: [initPlus('cha')] },
  'spectral sight|demon hunter|demon hunter|wow|3|wow': { entryData: { senses: [{ blindsight: 10 }] } },
  'rakish audacity|rogue|swashbuckler|wow|3|wow': { changes: [initPlus('cha')] },
  'tactical wit|wizard|war|xge|2|xge': { changes: [initPlus('int')] },
  'temporal awareness|wizard|chronurgy|egw|2|egw': { changes: [initPlus('int')] },
  // Foundry's advantage on initiative belongs to the 2024 feature of the same name.
  'remarkable athlete|fighter|champion|phb|7|phb': { replace: true, changes: [{ key: 'custom.checks.athlete' }] },
  'survivalist|rogue|scout|xge|3|xge': { entryData: { skillProficiencies: [{ nature: true, survival: true }], insteadFrom: { skill: [] } } },
  'second-story work|rogue|thief|xphb|3|xphb': { changes: [speedEqualsWalk('climb')] },
  'dread allegiance|rogue|scion of the three|frhof|3|frhof': {
    choose: { label: 'Choose one of the Dead Three', options: { Bane: DEAD_THREE('psychic', 'minor illusion'), Bhaal: DEAD_THREE('poison', 'blade ward'), Myrkul: DEAD_THREE('necrotic', 'chill touch') } },
  },
  'elegant courtier|fighter|samurai|xge|7|xge': { changes: [skillsPlus('wis', 0, 'persuasion')] },
  'inspiring commander|fighter|banneret|frhof|18|frhof': { entryData: { conditionImmune: ['charmed', 'frightened'] } },
  'otherworldly glamour|ranger|fey wanderer|tce|3|tce': FEY_GLAMOUR,
  'otherworldly glamour|ranger|fey wanderer|xphb|3|xphb': FEY_GLAMOUR,
  'frigid explorer|ranger|winter walker|frhof|3|frhof': resist('cold'),
  'hungering might|ranger|hollow warden|rhw|7|rhw': { changes: [savesPlus('wis', 1, ['con'])] },
  'aquatic affinity|druid|sea|xphb|6|xphb': { changes: [speedEqualsWalk('swim')] },
  "nature's ward|druid|land|xphb|10|xphb": {
    replace: true,
    entryData: { conditionImmune: ['poisoned'] },
    bySpellOption: { 'Arid Land': resist('fire'), 'Polar Land': resist('cold'), 'Temperate Land': resist('lightning'), 'Tropical Land': resist('poison') },
  },
  'giant power|barbarian|giant|bgg|3|bgg': { entryData: { languageProficiencies: [{ giant: true }], insteadFrom: { language: ['any'] } } },
  'path of the kensei|monk|kensei|xge|3|xge': {
    entryData: {
      weaponKinds: [
        { label: 'Choose a melee weapon as a kensei weapon', count: 1, kind: 'melee', without: NO_HEAVY_OR_SPECIAL, monk: true },
        { label: 'Choose a ranged weapon as a kensei weapon', count: 1, kind: 'ranged', without: NO_HEAVY_OR_SPECIAL, also: ['longbow'], monk: true },
        ...[6, 11, 17].map((level) => ({ label: 'Choose another kensei weapon', count: 1, level, without: NO_HEAVY_OR_SPECIAL, also: ['longbow'], monk: true })),
      ],
    },
  },
  'training in war and song (bladesinging)|wizard|bladesinging|tce|2|tce': { entryData: { weaponKinds: [{ label: 'Choose a one-handed melee weapon', count: 1, kind: 'melee', without: ['2H'] }] } },
  'spell resistance|wizard|abjuration|phb|14|phb': resist('damage from spells'),
  'spell resistance|wizard|abjurer|xphb|14|xphb': resist('damage from spells'),
  'necromancy spellbook|wizard|necromancer|au|3|au': resist('necrotic'),
  'empowered evocation|wizard|evocation|phb|10|phb': { changes: [cantripPlus('int', { schools: ['V'] })] },
  'empowered evocation|wizard|evoker|xphb|10|xphb': { changes: [cantripPlus('int', { schools: ['V'] })] },
  'dragon ancestor|sorcerer|draconic|phb|1|phb': DRAGON_ANCESTOR,
  'elemental affinity|sorcerer|draconic|xphb|6|xphb': ELEMENTAL_AFFINITY,
  'fire in the veins|sorcerer|pyromancer (psk)|psk|6|psk': resist('fire'),
  'fiery soul|sorcerer|pyromancer (psk)|psk|18|psk': { entryData: { immune: ['fire'] } },
  'power of shadow|sorcerer|shadow|rhw|3|rhw': { entryData: { senses: [{ darkvision: 120, blindsight: 10 }] } },
  'elemental gift|warlock|genie|tce|6|tce': { bySpellOption: { Dao: resist('bludgeoning'), Djinni: resist('thunder'), Efreeti: resist('fire'), Marid: resist('cold') } },
  'radiant soul|warlock|celestial|xge|6|xge': RADIANT_SOUL,
  'radiant soul|warlock|celestial|xphb|6|xphb': RADIANT_SOUL,
  'necrotic husk|warlock|undead|vrgr|10|vrgr': resist('necrotic'),
  'necrotic husk|warlock|undead|rhw|10|rhw': resist('necrotic'),
  'alchemical savant|artificer|alchemist|tce|5|tce': ALCHEMY('acid', 'fire', 'necrotic', 'poison'),
  'alchemical savant|artificer|alchemist|efa|5|efa': ALCHEMY('acid', 'fire', 'poison'),
  'eyes of night|cleric|twilight|tce|1|tce': { entryData: { senses: [{ darkvision: 300 }] } },
  'soul of the forge|cleric|forge|xge|6|xge': { entryData: { resist: ['fire'] }, changes: [{ key: 'custom.ac.bonus.heavy', value: 1 }] },
  'saint of forge and fire|cleric|forge|xge|17|xge': { changes: [{ key: 'custom.resist.heavy', value: NONMAGICAL }] },
  // "a flying speed equal to your current walking speed whenever you are not underground or indoors"
  'stormborn|cleric|tempest|phb|17|phb': { changes: [{ ...speedEqualsWalk('fly'), where: 'outdoors' }] },
  'wind soul|sorcerer|storm|xge|18|xge': { changes: [{ key: 'system.attributes.movement.fly', mode: 'UPGRADE', value: 60 }] },
  'emissary of redemption|paladin|redemption|xge|20|xge': resist('all damage dealt by other creatures'),
  'implements of mercy|monk|mercy|xphb|3|xphb': { entryData: { skillProficiencies: [{ insight: true, medicine: true }], toolProficiencies: [{ 'herbalism kit': true }] } },
  // The Foundry data adds the 60 feet as well, which would make it 120 for who has no darkvision.
  'darkvision|monk|shadow|xphb|3|xphb': { replace: true, changes: extendDarkvision(60, 60) },
  'aura of warding|paladin|ancients|phb|7|phb': { entryData: { resist: ['damage from spells'] } },
  'aura of warding|paladin|ancients|xphb|7|xphb': { entryData: { resist: ['necrotic', 'psychic', 'radiant'] } },
  'aura of alacrity|paladin|glory|tce|7|tce': { changes: [walkPlus(10)] },
  'dread ambusher|ranger|gloom stalker|xge|3|xge': { changes: [{ key: 'system.attributes.init.bonus', mode: 'ADD', value: '@abilities.wis.mod' }] },
  'umbral sight|ranger|gloom stalker|xge|3|xge': { changes: extendDarkvision(60, 30) },
  'umbral sight|ranger|gloom stalker|xphb|3|xphb': { replace: true, changes: extendDarkvision(60, 60) },
  'eyes of the dark|sorcerer|shadow|xge|1|xge': { entryData: { senses: [{ darkvision: 120 }] } },
  'beguiling defenses|warlock|archfey|xphb|10|xphb': { entryData: { conditionImmune: ['charmed'] } },
  'psychic defenses|sorcerer|aberrant mind|tce|6|tce': { entryData: { resist: ['psychic'] } },
  // Chosen after each rest; the sheet shows your current choice.
  'fiendish resilience|warlock|fiend|phb|10|phb': { entryData: { resist: [{ choose: { from: DAMAGE_TYPES } }] } },
  'fiendish resilience|warlock|fiend|xphb|10|xphb': { entryData: { resist: [{ choose: { from: DAMAGE_TYPES.filter((x) => x !== 'force') } }] } },
  // The chosen option can be replaced after a rest; the sheet shows your current one.
  "hunter's prey|ranger|hunter|xphb|3|xphb": { choose: { label: "Choose a Hunter's Prey option", options: plain('Colossus Slayer', 'Horde Breaker') } },
  'defensive tactics|ranger|hunter|xphb|7|xphb': { choose: { label: 'Choose a Defensive Tactics option', options: plain('Escape the Horde', 'Multiattack Defense') } },
  'divine fury|barbarian|zealot|xge|3|xge': { choose: { label: "Choose Divine Fury's damage type", options: plain('Necrotic', 'Radiant') } },
  'armor model|artificer|armorer|tce|3|tce': {
    choose: {
      label: 'Choose an armor model',
      options: { Guardian: { changes: [armorWeapon('Thunder Gauntlets', '1d8', 'T')] }, Infiltrator: { changes: [armorWeapon('Lightning Launcher', '1d6', 'L', LAUNCHER), walkPlus(5)] } },
    },
  },
  'armor model|artificer|armorer|efa|3|efa': {
    choose: {
      label: 'Choose an armor model',
      options: {
        Dreadnaught: { changes: [armorWeapon('Force Demolisher', '1d10', 'O', { property: ['R'], attackNote: 'reach', ...better('2d6') })] },
        Guardian: { changes: [armorWeapon('Thunder Pulse', '1d8', 'T', better('1d10'))] },
        Infiltrator: { changes: [armorWeapon('Lightning Launcher', '1d6', 'L', { ...LAUNCHER, ...better('2d6') }), walkPlus(5)] },
      },
    },
  },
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
  'dragon hide|xge': { changes: [...ac('draconic'), strike('Claws', '1d4', 'slashing')] },
  'observant|phb': { changes: [{ key: 'custom.passive.perception', value: 5 }] },
  'athlete|xphb': { changes: [speedEqualsWalk('climb')] },
  'child of the sea|wow': { changes: [speedEqualsWalk('swim')] },
  'mark of passage|efa': { changes: [walkPlus(5)] },
  'transmuted anatomy|au': { changes: [walkPlus(5)] },
  'aberrant anatomy|rhw': { entryData: { senses: [{ blindsight: 15 }] } },
  'strike of the giants|bgg': {
    choose: { label: 'Choose a strike', options: { 'Cloud Strike': {}, 'Fire Strike': {}, 'Frost Strike': {}, 'Hill Strike': {}, 'Stone Strike': {}, 'Storm Strike': {} } },
  },
  'altered|crookedmoon24': {
    choose: {
      label: 'Choose a physical augmentation',
      options: {
        'Aquatic Adaptation': { changes: [speedEqualsWalk('swim')] },
        'Natural Armor': { choose: { label: 'Choose the ability for Natural Armor', options: { Dexterity: { changes: [naturalArmor(13, 'dex')] }, Constitution: { changes: [naturalArmor(13, 'con')] } } } },
        'Natural Weapons': { changes: [strike('Natural Weapons', '1d8', 'bludgeoning', 'piercing', 'slashing')] },
        'Night Vision': { changes: extendDarkvision(60, 30) },
      },
    },
  },
  'elemental adept|phb': ELEMENTAL_ADEPT,
  'elemental adept|xphb': ELEMENTAL_ADEPT,
};

/** "name|source" */
export const OPTIONAL_FEATURE_OVERRIDES: Record<string, Override> = {
  'defense|phb': { replace: true, changes: [{ key: 'custom.ac.bonus.armored', value: 1 }] },
  'gift of the depths|xge': { changes: [speedEqualsWalk('swim')] },
  'gift of the depths|xphb': { changes: [speedEqualsWalk('swim')] },
};

const ENHANCEMENTS: Record<string, Override> = {
  'Manta Glide': {},
  'Nimble Climber': { changes: [speedEqualsWalk('climb')] },
  'Underwater Adaptation': { changes: [speedEqualsWalk('swim')] },
};

/** "trait|species|source": the species' own source, also for its subraces' traits. */
export const SPECIES_TRAIT_OVERRIDES: Record<string, Override> = {
  'hare-trigger|harengon|wbtw': { changes: [INIT_PROFICIENT] },
  'hare-trigger|harengon|mpmm': { changes: [INIT_PROFICIENT] },
  'integrated protection|warforged|efa': { replace: true, changes: [{ key: 'system.attributes.ac.bonus', mode: 'ADD', value: 1 }] },
  'tauren lineage (taunka)|tauren|wow': { changes: [{ key: 'system.attributes.ac.bonus', mode: 'ADD', value: 1 }] },
  // Stensia: "Your hit point maximum increases by 2, and it increases by 2 every time you gain a level."
  'tough|human (innistrad)|psi': { changes: [{ key: 'system.attributes.hp.bonuses.level', mode: 'ADD', value: 2 }] },
  // Ixalan goblins: "You can't use your climbing speed while you wear medium or heavy armor."
  'agile climber|goblin|psz': { changes: [{ key: 'system.attributes.movement.climb', mode: 'UPGRADE', value: 25, unless: 'medium' }] },
  'animal enhancement|simic hybrid|ggr': {
    replace: true,
    choose: [
      { label: 'Choose an animal enhancement', options: ENHANCEMENTS },
      {
        label: 'Choose a second animal enhancement',
        level: 5,
        options: { ...ENHANCEMENTS, 'Grappling Appendage': { changes: [strike('Grappling Appendage', '1d6', 'bludgeoning')] }, Carapace: { changes: [{ key: 'custom.ac.bonus.notHeavy', value: 1 }] }, 'Acid Spit': {} },
      },
    ],
  },
  // Half-elf descents; each has some of these.
  'variant feature (choose 1)|half-elf|phb': {
    choose: {
      label: 'Choose a variant feature',
      options: {
        'Skill Versatility': { entryData: { skillProficiencies: [{ any: 2 }] } },
        'Elf Weapon Training': { entryData: { weaponProficiencies: [{ longsword: true, shortsword: true, shortbow: true, longbow: true }] } },
        Cantrip: { entryData: { additionalSpells: [{ ability: 'int', known: { _: [{ choose: 'level=0|class=Wizard' }] } }] } },
        'Drow Magic': {
          entryData: { additionalSpells: [{ ability: 'cha', known: { 1: ['dancing lights#c'] }, innate: { 3: { daily: { 1: ['faerie fire'] } }, 5: { daily: { 1: ['darkness'] } } } }] },
        },
        'Fleet of Foot': { changes: [walkPlus(5)] },
        'Mask of the Wild': {},
        Swim: { changes: [{ key: 'system.attributes.movement.swim', mode: 'UPGRADE', value: 30 }] },
      },
    },
  },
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
  const more = { _choose: ov.choose, _bySpellOption: ov.bySpellOption, _later: ov.later, _entryNeeds: ov.entryNeeds };
  if (ov.replace || !foundry) return { name: foundry?.name ?? name, entryData: ov.entryData, effects: [own], ...more };
  const entryData: Any = { ...(foundry.entryData ?? {}) };
  for (const [k, v] of Object.entries(ov.entryData ?? {})) entryData[k] = Array.isArray(v) ? mergeBlocks(entryData[k], v) : v;
  return { ...foundry, isIgnored: false, entryData, effects: [...(foundry.effects ?? []), own], ...more };
}

/** Proficiency blocks are alternatives to choose from, so what an override adds goes into the one block; plain lists get longer. */
function mergeBlocks(have: any[] | undefined, add: any[]): any[] {
  if (!have?.length) return add;
  const block = (x: any) => typeof x === 'object' && !x.choose;
  if (have.length === 1 && add.length === 1 && block(have[0]) && block(add[0])) return [{ ...have[0], ...add[0] }];
  return [...have, ...add];
}
