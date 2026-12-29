/* eslint-disable @typescript-eslint/no-explicit-any */
import { type SpeciesSheetNotes, type SpeciesUnlock, speciesSheetNotes, speciesUnlocks, traitLabel } from './speciesUnlocks';
import { customEntity } from '../data/customItem';
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import { refEntity } from '../data/featureRefs';
import { ABILITIES, ABILITY_NAMES, type Ability, type Any, SKILLS, escapeRegExp, mod, parseRef, plusText, refOf, signed, titleCase, uniq } from '../data/util';
import type { Character, InventoryItem } from '../model/character';
import { byStepOrder } from '../model/steps';
import { levelIndexInfo } from '../model/levels';
import { type Analysis, analyze, preparesOwn } from './analyze';
import { type Fighter, unarmedAttacks, weaponAttacks } from './attacks';
import { AC_CALCS } from './foundry';
import { type ItemEffects, canAttune, itemEffects } from './itemEffects';
import { type ClassResource, classResources } from './resources';
import { type LimitedUse, limitedUses, resolved } from './uses';
import type { RelevantFor } from './relevant';
import { type Carry, carrying, pounds } from './carry';
import { computeSlots, maxSpellLevel } from './spellcasting';
import type { AcWhile, FeatureEntry, StepId } from './types';
import { isWeaponProficient, weaponProfLabel } from './weapons';

export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export { STANDARD_ARRAY } from '../model/character';

export function pointBuySpent(base: Record<Ability, number>): number {
  return ABILITIES.reduce((s, a) => s + (POINT_BUY_COST[base[a]] ?? 99), 0);
}

export interface AbilityLine {
  base: number;
  bonus: number;
  score: number;
  mod: number;
  sources: { from: string; amount: number }[];
}

export interface Attack {
  name: string;
  bonus: string;
  damage: string;
  notes?: string;
  /** Always attacks with Disadvantage (a Heavy weapon in the wrong hands); the notes say why. */
  disadvantage?: boolean;
  /** A cantrip, not a weapon. */
  cantrip?: boolean;
  /** Fists, claws, a bite. */
  unarmed?: boolean;
}

export interface SpellClassSheet {
  ref: string;
  name: string;
  ability: Ability;
  dc: number;
  attack: number;
  cantrips: Any[];
  spells: Any[]; // known / spellbook / prepared list
  prepared: Set<string>;
  spellbook: boolean;
}

export interface Sheet {
  analysis: Analysis;
  abilities: Record<Ability, AbilityLine>;
  totalLevel: number;
  profBonus: number;
  saves: Record<Ability, { prof: boolean; value: number }>;
  skills: { name: string; ability: Ability; prof: boolean; expertise: boolean; value: number }[];
  passivePerception: number;
  initiative: number;
  speed: string;
  size: string;
  darkvision?: number;
  /** Other senses ("Blindsight 10 ft"). */
  senses: string[];
  defenses: { resist: string[]; immune: string[]; conditionImmune: string[] };
  /** Automatic effects applied from 5etools' structured (Foundry) data. */
  applied: { from: string; text: string }[];
  /** Chosen weapon masteries with the mastery property's rules text. `carried`: the kind of weapon it's for, if you have one with you. */
  masteries: { weapon: string; weaponName: string; mastery: string; carried?: string; entries: unknown[] }[];
  ac: number;
  /** What it's made of: "Chain Mail + Shield + Defense". */
  acNote: string;
  /** What about your armor and magic items doesn't count, or slows you down. */
  gearNotes: string[];
  hpMax: number;
  hpPerLevel: { charLevel: number; cls: string; clsLevel: number; hp: number; method: string }[];
  hitDice: string;
  hitDiceTotal: string;
  attacks: Attack[];
  profs: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  features: FeatureEntry[];
  /** How to read a feature's book text for this character: its level, what it refers to, which of its options weren't picked. */
  reading: (f: FeatureEntry) => RelevantFor;
  /** Species traits that unlock at later character levels, and what the sheets say about them at this level. */
  speciesUnlocks: SpeciesUnlock[];
  speciesNotes: SpeciesSheetNotes;
  feats: Any[];
  spellcasting: SpellClassSheet[];
  /** Spells you have without preparing or learning them; `cls`: the class they belong to. */
  alwaysSpells: { spell: Any; from: string; note?: string; cls?: string }[];
  slots: number[];
  pact?: { count: number; level: number };
  /** Limited-use class features (Lay on Hands, Rage…) at the current levels. */
  resources: ClassResource[];
  /** Those and everything else you can use only so often: subclass features, species traits, feats. */
  limited: LimitedUse[];
  /** "3d6" */
  sneakAttack?: string;
  carry: Carry;
  inventory: InventoryItem[];
  coins: { cp: number; sp: number; ep: number; gp: number; pp: number };
  classLine: string;
  speciesLine: string;
  backgroundLine: string;
  warnings: { step: StepId; text: string; spec?: string }[];
}

const SIZE_NAMES: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan', V: 'Varies' };
const baseType = (t?: string) => (t || '').split('|')[0];
const ARMOR_KINDS: Record<string, string> = { LA: 'light', MA: 'medium', HA: 'heavy', S: 'shield' };

function computeScores(char: Character, a: Analysis): Record<Ability, AbilityLine> {
  const out = {} as Record<Ability, AbilityLine>;
  for (const ab of ABILITIES) {
    const base = char.abilities.base[ab] ?? 10;
    const sources = a.grants.abilityBonus.filter((b) => b.ability === ab);
    // Species/background bonuses aren't capped; ASIs and feats can't push a score above their cap (20, or 30 for epic boons).
    let score = base + sources.filter((s) => !s.cap).reduce((sum, b) => sum + b.amount, 0);
    for (const c of sources.filter((s) => s.cap)) score = Math.max(score, Math.min(score + c.amount, c.cap ?? 20));
    out[ab] = { base, bonus: score - base, score, mod: mod(score), sources: sources.map((s) => ({ from: s.from, amount: s.amount })) };
  }
  return out;
}

/** The same scores with what magic items make of them: a Belt of Dwarvenkind adds, Gauntlets of Ogre Power set. */
function withItems(own: Record<Ability, AbilityLine>, worn: WornItem[]): Record<Ability, AbilityLine> {
  const out = {} as Record<Ability, AbilityLine>;
  for (const ab of ABILITIES) {
    const line = own[ab];
    const sources = [...line.sources];
    let score = line.score;
    const raise = (to: number, from: string) => {
      if (to <= score) return;
      sources.push({ from, amount: to - score });
      score = to;
    };
    for (const { item, fx } of worn) for (const x of fx.addScores) if (x.ability === ab) raise(Math.min(score + x.amount, x.max), item.name);
    const set = worn.flatMap(({ item, fx }) => fx.setScores.filter((x) => x.ability === ab).map((x) => ({ from: item.name as string, score: x.score }))).sort((x, y) => y.score - x.score)[0];
    if (set) raise(set.score, set.from);
    out[ab] = { ...line, bonus: score - line.base, score, mod: mod(score), sources };
  }
  return out;
}

interface WornItem {
  item: Any;
  fx: ItemEffects;
}

/** The magic items in the pack that do something for your numbers, as far as you can wear them and attune to them. */
function wornItems(items: Any[], a: Analysis): { worn: WornItem[]; notes: string[] } {
  const classes = a.classes.map((c) => String(c.cls.name).toLowerCase());
  const artificer = a.classes.find((c) => c.cls.name === 'Artificer')?.level ?? 0;
  const limit = 3 + [10, 14, 18].filter((lv) => lv <= artificer).length;
  const worn: WornItem[] = [];
  const over: string[] = [];
  let attuned = 0;
  for (const item of uniq(items)) {
    const kind = ARMOR_KINDS[baseType(item.type)];
    if (kind && !a.grants.armor.has(kind)) continue;
    const fx = itemEffects(item);
    if (!fx) continue;
    if (item.reqAttune) {
      if (!canAttune(item, classes, a.classes.some((c) => c.caster))) continue;
      if (attuned >= limit) {
        over.push(item.name);
        continue;
      }
      attuned++;
    }
    worn.push({ item, fx });
  }
  return { worn, notes: over.length ? [`You can attune to ${limit} magic items, so ${listed(over)} ${over.length > 1 ? "don't" : "doesn't"} count.`] : [] };
}

const listed = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** The armor class a suit of armor gives by itself, or what a shield adds. Magic ones add their own bonus ("+1 Chain Mail"). */
export function wornAc(i: Any, dex: number, mediumDexMax: number): number {
  const t = baseType(i.type);
  const own = Number(i.bonusAc) || 0;
  if (t === 'S') return (i.ac ?? 2) + own;
  return (i.ac ?? 10) + own + (t === 'LA' ? dex : t === 'MA' ? Math.min(dex, mediumDexMax) : 0);
}

export const COIN_KINDS = ['cp', 'sp', 'ep', 'gp', 'pp'] as const;

/** The coins starting equipment gives, from its value in copper. */
export function startingCoins(cp: number): Sheet['coins'] {
  return { cp: cp % 10, sp: Math.floor((cp % 100) / 10), ep: 0, gp: Math.floor(cp / 100), pp: 0 };
}

/** A cantrip's damage dice at this character level; undefined when it doesn't hurt by itself (Booming Blade is an attack with your weapon). */
function cantripDice(c: Any, level: number): { dice: string; wounded?: string; beams: number } | undefined {
  const at = (scaling: Record<string, string>) => Object.entries(scaling).filter(([lv]) => Number(lv) <= level).at(-1)?.[1];
  const scaling = c.scalingLevelDice;
  if (Array.isArray(scaling)) {
    // Toll the Dead: more against a creature that's missing Hit Points.
    if (!c.savingThrow) return undefined;
    const dice = at(scaling[0]?.scaling ?? {});
    return dice ? { dice, wounded: scaling.filter((x: Any) => /wounded/i.test(x.label ?? '')).map((x: Any) => at(x.scaling ?? {}))[0], beams: 1 } : undefined;
  }
  if (scaling?.scaling) return { dice: at(scaling.scaling) ?? '', beams: 1 };
  // Eldritch Blast has no such table: it gets more beams instead.
  const text = JSON.stringify([c.entries, c.entriesHigherLevel]);
  const dice = c.spellAttack && /\bbeams\b/.test(text) ? /\{@damage ([^}|]+)/.exec(text)?.[1] : undefined;
  return dice ? { dice, beams: 1 + [5, 11, 17].filter((lv) => lv <= level).length } : undefined;
}

/** Everything you carry, as far as the books (or you) say what it is. */
function carried(char: Character, a: Analysis, view: DataView): { inventory: InventoryItem[]; items: Any[] } {
  const inventory: InventoryItem[] = [...a.gear.items, ...char.equipment.extra];
  return { inventory, items: inventory.map((i) => (i.ref ? view.findItem(i.ref) : customEntity(i))).filter(Boolean) as Any[] };
}

export function derive(char: Character, view: DataView): Sheet {
  // Pass 1 without scores (for ability totals), pass 2 with scores (prereqs, prepared counts).
  const pass1 = analyze(char, view);
  const prelim = computeScores(char, pass1);
  const scoresOf = (lines: Record<Ability, AbilityLine>) => Object.fromEntries(ABILITIES.map((x) => [x, lines[x].score])) as Record<Ability, number>;
  const a = analyze(char, view, scoresOf(prelim), scoresOf(withItems(prelim, wornItems(carried(char, pass1, view).items, pass1).worn)));
  const { inventory, items: invItems } = carried(char, a, view);
  const { worn: magic, notes: gearNotes } = wornItems(invItems, a);
  const abilities = withItems(computeScores(char, a), magic);
  const g = a.grants;
  const totalLevel = Math.max(1, char.levels.length);
  const pb = 2 + Math.floor((totalLevel - 1) / 4) + magic.reduce((sum, x) => sum + x.fx.profBonus, 0);
  const m = (ab: Ability) => abilities[ab].mod;
  const plusMod = (b: { ability: Ability; min?: number }, least = -Infinity) => Math.max(b.min ?? least, m(b.ability));

  const saves = Object.fromEntries(
    ABILITIES.map((ab) => {
      const extra = g.saveBonus.filter((b) => b.saves.includes(ab)).reduce((sum, b) => sum + plusMod(b), 0);
      const items = magic.flatMap((x) => x.fx.saves).reduce((sum, x) => sum + (x.abilities.includes(ab) ? x.amount : 0), 0);
      return [ab, { prof: g.saves.has(ab), value: m(ab) + (g.saves.has(ab) ? pb : 0) + extra + items }];
    }),
  ) as Sheet['saves'];
  const featNames = g.feats.map((f) => parseRef(f.ref).name.toLowerCase());
  const has = (n: string) => g.features.some((f) => f.name.toLowerCase() === n.toLowerCase());
  const half = Math.floor(pb / 2);
  const jack = has('Jack of All Trades') ? half : 0;
  // 2014 Champion's Remarkable Athlete: half your proficiency bonus, rounded up, on Strength, Dexterity and Constitution checks.
  const athlete = (ab: Ability) => (g.halfProfAthlete && ['str', 'dex', 'con'].includes(ab) ? Math.ceil(pb / 2) : 0);
  const checks = magic.reduce((sum, x) => sum + x.fx.checks, 0);
  const skills = SKILLS.map((s) => {
    const prof = g.skills.has(s.name);
    const exp = prof && g.expertise.has(s.name);
    const extra = g.skillBonus.filter((b) => b.skill === s.name).reduce((sum, b) => sum + plusMod(b, 1), 0);
    const value = m(s.ability) + (exp ? pb * 2 : prof ? pb : Math.max(jack, athlete(s.ability))) + extra + checks;
    return { name: s.name, ability: s.ability, prof, expertise: exp, value };
  });
  const perception = skills.find((s) => s.name === 'perception')!.value;
  // Initiative is a Dexterity check: in 2014 a bard's half proficiency bonus counts too, in 2024 only for skills.
  const jackAll = a.classes.some((c) => c.cls.name === 'Bard' && c.cls.edition !== 'one') ? jack : 0;
  const alert = g.feats.map((f) => parseRef(f.ref)).find((f) => f.name.toLowerCase() === 'alert');
  const initiative =
    m('dex') + g.initBonus + checks + (alert && alert.source !== 'XPHB' ? 5 : 0) + (g.initProf || alert?.source === 'XPHB' ? pb : Math.max(jackAll, athlete('dex')));

  // HP
  const info = levelIndexInfo(char);
  const hpPerLevel: Sheet['hpPerLevel'] = [];
  let hpMax = 0;
  const conMod = m('con');
  info.forEach((li, i) => {
    const cls = view.findClass(li.cls);
    const faces = cls?.hd?.faces ?? 8;
    let hp: number;
    let method: string = char.settings.hpMethod;
    const typed = char.levels[i].hp;
    if (char.settings.hpMethod === 'manual') {
      hp = typed ?? (i === 0 ? faces : Math.floor(faces / 2) + 1);
      if (!typed) method = i === 0 ? 'max (not entered)' : 'average (not entered)';
    } else if (i === 0) {
      hp = faces;
      method = 'max';
    } else if (char.settings.hpMethod === 'max') hp = faces;
    else if (char.settings.hpMethod === 'roll' && char.levels[i].hp) hp = char.levels[i].hp!;
    else {
      hp = Math.floor(faces / 2) + 1;
      method = char.settings.hpMethod === 'roll' ? 'average (not rolled)' : 'average';
    }
    const total = Math.max(1, hp + conMod);
    hpPerLevel.push({ charLevel: li.charLevel, cls: cls?.name ?? li.cls, clsLevel: li.clsLevel, hp: total, method });
    hpMax += total;
  });
  // HP bonuses from book data (Tough, Dwarven Toughness, Draconic Resilience…)
  hpMax += g.hpFlat + g.hpPerLevel * totalLevel;

  const hdCount: Record<number, number> = {};
  for (const st of a.classes) {
    const f = st.cls.hd?.faces ?? 8;
    hdCount[f] = (hdCount[f] ?? 0) + st.level;
  }
  const hitDice = Object.entries(hdCount)
    .sort((x, y) => Number(y[0]) - Number(x[0]))
    .map(([f, n]) => `${n}d${f}`)
    .join(' + ');

  // The character stores how far their coins differ from what the starting equipment gives (less, once spent).
  const start = startingCoins(a.gear.cp);
  const coins = Object.fromEntries(COIN_KINDS.map((k) => [k, Math.max(0, char.equipment.coins[k] + start[k])])) as Sheet['coins'];

  // AC: the best of what you can wear, each with and without a shield, since some bonuses need you to go without.
  const trained = (i: Any) => g.armor.has(ARMOR_KINDS[baseType(i.type)]);
  const dex = m('dex');
  const naturalArmor = [...g.naturalArmor, ...magic.filter((x) => x.fx.armor).map((x) => ({ ...x.fx.armor!, from: x.item.name as string }))];
  // A Tortle gets nothing from armor.
  const armors = g.naturalArmor.some((n) => n.noArmor) ? [] : uniq(invItems).filter((i) => ['LA', 'MA', 'HA'].includes(baseType(i.type)));
  const shields = uniq(invItems).filter((i) => baseType(i.type) === 'S');
  const shield = shields
    .filter(trained)
    .map((i) => ({ name: i.name as string, ac: wornAc(i, dex, g.mediumDexMax) }))
    .sort((x, y) => y.ac - x.ac)[0];
  // Unarmored formulas (Unarmored Defense, Draconic Resilience, Dragon Hide…) come from the data and the override table.
  const candidates: { ac: number; note: string; noShield?: boolean; armor?: Any }[] = [
    { ac: 10 + dex, note: 'Unarmored' },
    ...[...g.acCalcs].flatMap(([calc, note]) => {
      const c = AC_CALCS[calc];
      return c ? [{ ac: c.base + c.abilities.reduce((sum, ab) => sum + m(ab), 0), note, noShield: !c.shield }] : [];
    }),
    ...naturalArmor.map((n) => ({ ac: n.base + n.abilities.reduce((sum, ab) => sum + m(ab), 0), note: n.from })),
    ...armors.filter(trained).map((i) => ({ ac: wornAc(i, dex, g.mediumDexMax), note: i.name as string, armor: i })),
  ];
  const acBonuses = [...g.acBonuses, ...magic.filter((x) => x.fx.ac).map((x) => ({ from: x.item.name as string, ...x.fx.ac! }))];
  const FITS: Record<AcWhile, (armor: Any | undefined, shield: boolean) => boolean> = {
    always: () => true,
    armored: (armor) => !!armor,
    heavy: (armor) => baseType(armor?.type) === 'HA',
    notHeavy: (armor) => baseType(armor?.type) !== 'HA',
    unarmored: (armor, sh) => !armor && !sh,
    noShield: (_armor, sh) => !sh,
  };
  const best = candidates
    .flatMap((c) =>
      (shield && !c.noShield ? [false, true] : [false]).map((sh) => {
        const extra = acBonuses.filter((b) => FITS[b.while](c.armor, sh));
        return { ...c, shield: sh, extra, total: c.ac + (sh ? shield.ac : 0) + extra.reduce((sum, b) => sum + b.amount, 0) };
      }),
    )
    .sort((x, y) => y.total - x.total)[0];
  const ac = best.total;
  // "Defense feat" and "Fighter 1: Defense" are both just "Defense" here.
  const acNote = uniq([best.note, ...(best.shield ? [shield.name] : []), ...best.extra.map((b) => b.from.replace(/^.*: /, '').replace(/ feat$/, ''))]).join(' + ');
  for (const i of [...armors, ...shields])
    if (!trained(i)) gearNotes.push(`${i.name} doesn't count: you aren't trained with ${baseType(i.type) === 'S' ? 'shields' : `${ARMOR_KINDS[baseType(i.type)]} armor`}.`);
  /** Without armor or a shield: monks and barbarians need it. */
  const bare = !best.armor && !best.shield;

  // Speed
  const sp = a.species;
  const modes: Record<string, number> = { walk: 30 };
  const s0 = sp?.speed;
  if (typeof s0 === 'number') modes.walk = s0;
  else if (s0 && typeof s0 === 'object') {
    for (const [k, v] of Object.entries(s0 as Any)) {
      const n = typeof v === 'number' ? v : typeof v === 'object' ? (v as Any)?.number : v === true ? 'walk' : undefined;
      if (typeof n === 'number') modes[k] = n;
      else if (n === 'walk') modes[k] = -1; // equal to walking speed
    }
  }
  const unhindered = g.speedUnless.filter((x) => (x.unless === 'any' ? bare : baseType(best.armor?.type) !== 'HA' && (x.unless === 'heavy' || baseType(best.armor?.type) !== 'MA')));
  const tooHeavy = Number(best.armor?.strength) > abilities.str.score && !g.heavyArmorOk && !magic.some((x) => x.fx.heavyArmorOk);
  if (tooHeavy) gearNotes.push(`${best.armor!.name} needs Strength ${best.armor!.strength}: you're 10 feet slower in it.`);
  modes.walk = Math.max(modes.walk, ...magic.map((x) => Number(x.fx.speeds.walk) || 0));
  modes.walk += g.speedBonus + magic.reduce((sum, x) => sum + x.fx.speedBonus, 0) - (tooHeavy ? 10 : 0);
  for (const x of unhindered) if (x.mode === 'walk' && x.amount !== 'walk') modes.walk += x.amount;
  modes.walk = Math.max(0, modes.walk);
  const others = [...Object.entries(g.speeds), ...unhindered.map((x) => [x.mode, x.amount] as const), ...magic.flatMap((x) => Object.entries(x.fx.speeds))];
  for (const [k, v] of others) if (k !== 'walk') modes[k] = Math.max(modes[k] === -1 ? modes.walk : (modes[k] ?? 0), v === 'walk' ? modes.walk : v);
  for (const k of Object.keys(modes)) if (modes[k] === -1) modes[k] = modes.walk;
  const speed = [
    ...Object.entries(modes)
      .filter(([, v]) => v > 0)
      .sort(([a], [b]) => (a === 'walk' ? -1 : b === 'walk' ? 1 : a.localeCompare(b)))
      .map(([k, v]) => `${k === 'walk' ? '' : `${k} `}${v} ft`),
    ...g.speedWhere
      .map((x) => ({ ...x, amount: x.amount === 'walk' ? modes.walk : x.amount }))
      .filter((x) => x.amount > (modes[x.mode] ?? 0))
      .map((x) => `${x.mode} ${x.amount} ft (${x.where})`),
  ].join(', ');
  const size = SIZE_NAMES[g.size ?? char.choices['species:size']?.[0] ?? sp?.size?.[0] ?? 'M'] ?? 'Medium';

  const unlocks = speciesUnlocks(view, char);
  const speciesNotes = speciesSheetNotes(unlocks, totalLevel);
  const carry = carrying({ str: abilities.str.score, size, features: g.features.filter((f) => !(f.source === 'Species' && speciesNotes.locked.has(f.name))), items: inventory.map((i) => ({ qty: i.qty, item: i.ref ? view.findItem(i.ref) : undefined, own: !!i.custom })), coins });
  if (carry.weight > carry.capacity) gearNotes.push(`You carry ${pounds(carry.weight)}, but you can carry only ${pounds(carry.capacity)}.`);

  // Attacks
  const rogue = has('Sneak Attack') ? a.classes.find((c) => c.cls.name === 'Rogue')?.level : undefined;
  const sneakAttack = rogue ? `${Math.ceil(rogue / 2)}d6` : undefined;
  /** 2014: heavy weapons are too large for Small creatures. 2024: they need Strength 13, or Dexterity 13 if they're ranged. */
  const tooHeavyFor = (ranged: boolean): string | undefined => {
    if (char.settings.edition === '2014') return ['Small', 'Tiny'].includes(size) ? `too heavy for a ${size} creature` : undefined;
    const need: Ability = ranged ? 'dex' : 'str';
    return abilities[need].score < 13 ? `heavy, needs ${ABILITY_NAMES[need]} 13` : undefined;
  };
  const plus = (i: Any, k: string) => Number(i[k]) || 0;
  // A magic weapon counts as the weapon it's made from (a "+1 Longsword" is a longsword).
  const kindOf = (w: Any): string => (w._base || w.baseItem ? (view.findItem(w._base ?? w.baseItem)?.name ?? w.name) : w.name);
  const weaponProf = (w: Any) => isWeaponProficient(g.weapons, { ...w, name: kindOf(w) });
  // A focus that's a "staff (also a Quarterstaff)" is that kind of weapon.
  const sameKind = (name: string) => name.toLowerCase().replace(/^(?:wooden )?staff$/, 'quarterstaff');
  const masteryOf = (w: Any) => g.weaponMasteries.find((m) => sameKind(m.weaponName) === sameKind(kindOf(w)))?.mastery;
  const fighter: Fighter = {
    grants: g,
    classes: a.classes,
    mod: m,
    pb,
    bare,
    has,
    knows: (n) => g.optionalFeatures.some((o) => o.ref.toLowerCase().startsWith(`${n.toLowerCase()}|`)) || featNames.includes(n.toLowerCase()),
    knowsRef: (r) => g.optionalFeatures.some((o) => o.ref.toLowerCase() === r.toLowerCase()),
    kindOf,
    proficient: weaponProf,
    masteryOf,
    sneak: sneakAttack,
    tooHeavy: tooHeavyFor,
    unarmedBonus: Math.max(0, ...magic.map((x) => x.fx.unarmed)),
  };
  const { special: naturalAttacks, plain: fists } = unarmedAttacks(fighter);
  const attacks: Attack[] = [...weaponAttacks(fighter, [...g.madeWeapons, ...uniq(invItems).filter((i) => i.weaponCategory)]), ...naturalAttacks];

  // Spellcasting
  const spellcasting: SpellClassSheet[] = [];
  /** What magic items add to the spells of a class (a Rod of the Pact Keeper: a warlock's). */
  const itemSpells = (cls?: string) => {
    const sum = (list: ({ amount: number; cls?: string[] } | undefined)[]) => list.reduce((n, x) => n + (x && (!x.cls || (cls && x.cls.includes(parseRef(cls).name.toLowerCase()))) ? x.amount : 0), 0);
    return { attack: sum(magic.map((x) => x.fx.spellAttack)), dc: sum(magic.map((x) => x.fx.spellDc)) };
  };
  for (const st of a.classes) {
    if (!st.caster?.ability) continue;
    const ab = st.caster.ability as Ability;
    // Only what you can still have: picks of a level you've gone back from stay in the character, not on the sheet.
    const pick = (suffix: string) => {
      const spec = a.specs.find((s) => s.id === `spells:${st.ref}:${suffix}`);
      return uniq(char.choices[spec?.id ?? ''] ?? [])
        .filter((r) => spec!.options.some((o) => o.value === r))
        .map((r) => view.findSpell(r))
        .filter(Boolean) as Any[];
    };
    const cantrips = pick('cantrips');
    const book = [...pick('book'), ...(g.bookSpells.filter((x) => x.cls === st.ref).map((x) => view.findSpell(x.ref)).filter(Boolean) as Any[])];
    const known = pick('known');
    const prepared = pick('prepared');
    const spellbook = book.length > 0 || a.specs.some((s) => s.id === `spells:${st.ref}:book`);
    const list = spellbook ? book : known.length ? known : prepared;
    if (!cantrips.length && !list.length && maxSpellLevel(st.caster, st.level) === 0) continue;
    const from = itemSpells(st.ref);
    spellcasting.push({
      ref: st.ref,
      name: st.sub && !st.cls.casterProgression ? `${st.cls.name} (${st.sub.shortName ?? st.sub.name})` : st.cls.name,
      ability: ab,
      dc: 8 + pb + m(ab) + from.dc,
      attack: pb + m(ab) + from.attack + g.attackBonus,
      cantrips,
      spells: list,
      // Known casters (2014 Bard, Sorcerer, Ranger, Warlock) don't prepare spells, so nothing is marked prepared.
      prepared: new Set((spellbook ? (preparesOwn(char, st.ref) ? [] : prepared) : known.length ? [] : list).map(refOf)),
      spellbook,
    });
  }
  const slotRes = computeSlots(a.classes.filter((c) => c.caster).map((c) => ({ info: c.caster!, level: c.level })));
  const alwaysSpells = uniq(g.alwaysSpells.map((s) => s.ref))
    .map((r) => {
      const s = g.alwaysSpells.find((x) => x.ref === r)!;
      return { spell: view.findSpell(r), from: s.from, note: s.note, cls: s.cls };
    })
    .filter((s) => s.spell) as Sheet['alwaysSpells'];

  // Cantrip attacks: the ones of your classes, then the ones a species, a feat or a subclass gives.
  const casts: { c: Any; cls?: string; ability: Ability }[] = spellcasting.flatMap((sc) => sc.cantrips.map((c) => ({ c, cls: sc.ref, ability: sc.ability })));
  for (const s of g.alwaysSpells) {
    const c = view.findSpell(s.ref);
    if (!c || c.level !== 0 || casts.some((x) => x.c === c)) continue;
    const ability = s.abilities?.length ? [...s.abilities].sort((x, y) => m(y) - m(x))[0] : (a.classes.find((st) => st.ref === s.cls)?.caster?.ability as Ability | undefined);
    if (ability) casts.push({ c, cls: s.cls, ability });
  }
  for (const { c, cls, ability } of casts) {
    if (c.name === 'Shillelagh') {
      // An attack with the club or quarterstaff you carry, not with the spell itself.
      for (const w of uniq(invItems).filter((i) => /^(club|quarterstaff)$/i.test(kindOf(i)))) {
        const hit = Math.max(m(ability), m('str')) + plus(w, 'bonusWeapon');
        const dmg = hit + plus(w, 'bonusWeaponDamage');
        const mastery = masteryOf(w);
        attacks.push({
          name: `Shillelagh (${w.name})`,
          bonus: signed(hit + (weaponProf(w) ? pb : 0) + plus(w, 'bonusWeaponAttack') + g.attackBonus),
          damage: `${cantripDice(c, totalLevel)?.dice ?? '1d8'}${plusText(dmg)} ${['bludgeoning', ...(c.damageInflict ?? [])].join(' or ')}`,
          notes: mastery ? `mastery: ${mastery}` : undefined,
          cantrip: true,
        });
      }
      continue;
    }
    const dice = cantripDice(c, totalLevel);
    if (!dice) continue;
    // Agonizing Blast: Eldritch Blast in 2014, the cantrip you chose for it in 2024.
    const agonizing = (c.name === 'Eldritch Blast' && g.optionalFeatures.some((o) => /^agonizing blast\|phb$/i.test(o.ref))) || g.features.some((f) => f.name === `Agonizing Blast (${c.name})`);
    const blast = /^Warlock\|/.test(cls ?? '') && agonizing ? m('cha') : 0;
    // Potent Spellcasting, Elemental Affinity…: to one damage roll of the spell.
    const once = g.cantripBonus
      .filter((b) => (!b.cls || b.cls === cls) && (!b.types || b.types.some((t) => (c.damageInflict ?? []).includes(t))) && (!b.schools || b.schools.includes(c.school)))
      .reduce((sum, b) => sum + plusMod(b, 0), 0);
    const more = plusText(blast + (dice.beams > 1 ? 0 : once));
    const beams = dice.beams > 1 ? `${dice.beams} beams, an attack roll for each` : '';
    const save = c.savingThrow ? `${titleCase(c.savingThrow[0])} save` : '';
    const items = itemSpells(cls);
    attacks.push({
      name: beams ? `${c.name} ×${dice.beams}` : c.name,
      bonus: c.spellAttack ? signed(pb + m(ability) + items.attack + g.attackBonus) : `DC ${8 + pb + m(ability) + items.dc}`,
      damage: `${dice.dice}${more} ${(c.damageInflict ?? []).join('/')}`.trim(),
      notes: [save, dice.wounded && `${dice.wounded}${more} if it's missing Hit Points`, beams, beams && once ? `${signed(once)} damage with one of them` : ''].filter(Boolean).join(', ') || undefined,
      cantrip: true,
    });
  }
  // What everyone can do comes last.
  attacks.push(...fists);

  // Lines
  const classLine = a.classes.map((c) => `${c.cls.name} ${c.level}${c.sub ? ` (${c.sub.shortName ?? c.sub.name})` : ''}`).join(' / ');
  const variantName = sp?._subraceName ?? (sp?._versionOf ? String(sp.name).replace(new RegExp(`^${escapeRegExp(sp._versionOf)}[;,]?\\s*`), '') : '');
  const speciesLine = sp ? `${a.speciesBase?.name ?? sp.name}${variantName ? ` (${variantName})` : ''}` : '';
  const feats = g.feats.map((f) => view.findFeat(f.ref)).filter(Boolean) as Any[];

  const languages = uniq([...g.languages].map(titleCase)).sort();
  // Limited uses
  const resources = classResources(a.classes, Object.fromEntries(ABILITIES.map((ab) => [ab, m(ab)])) as Record<Ability, number>);
  const picked = (id: string) => char.choices[id] ?? [];
  const inMyBooks = (ref: Any) => {
    const e = refEntity(ref, view);
    return e && view.allowed(e) ? e : undefined;
  };
  /** The class a feature belongs to, by where it says it's from. */
  const classOf = (f: FeatureEntry) => a.classes.find((c) => [c.cls.name, c.sub?.name, c.sub?.shortName].some((n) => n && new RegExp(`^${escapeRegExp(n)}( \\d|:|$)`).test(f.source)));
  const without = (f: FeatureEntry, heading: string) => {
    const about = a.specs.filter((x) => x.options.length <= 12 && x.options.some((o) => o.label === heading));
    if (!about.length) return false;
    // What was picked is a feature of its own ("Armor Model: Guardian"), unless a later feature builds on it (Perfected Armor).
    const mine = about.some((x) => x.options.some((o) => o.label === heading && picked(x.id).includes(o.value)));
    return !mine || g.features.some((x) => x.name === `${f.name}: ${heading}`);
  };
  const limited = limitedUses({
    features: g.features.map((f) => ({ ...f, entries: resolved(f.entries, inMyBooks) })),
    resources,
    env: (f) => {
      const st = classOf(f);
      const own = st && !f.source.startsWith(st.cls.name) ? st.sub : st?.cls;
      const feat = f.source === 'Feat' ? g.feats.map((x) => parseRef(x.ref)).find((x) => x.name.toLowerCase() === f.name.toLowerCase()) : undefined;
      return { mod: m, pb, level: st?.level ?? totalLevel, cls: st?.cls.name, source: feat?.source ?? own?.source, has };
    },
    // A trait that comes at a later level, and what a chosen beast can do, aren't yours to count.
    counts: (f) => !(f.source === 'Species' && speciesNotes.locked.has(f.name)) && !a.specs.some((x) => x.kind === 'beast' && x.options.some((x2) => f.name.endsWith(`: ${x2.label}`))),
    casts: g.freeCasts.map((c) => ({
      names: c.refs.map((r) => String(view.findSpell(r)?.name ?? parseRef(r).name)),
      each: c.each,
      count: c.count === 'pb' ? pb : ABILITIES.includes(c.count as Ability) ? Math.max(1, m(c.count as Ability)) : Number(c.count) || 1,
      rest: c.rest,
      from: c.from,
    })),
    without,
  });

  const immune = [...g.immune, ...magic.flatMap((x) => x.fx.immune)];
  return {
    analysis: a,
    abilities,
    totalLevel: char.levels.length,
    profBonus: pb,
    saves,
    skills,
    passivePerception: 10 + perception + g.passivePerception,
    initiative,
    speed,
    size,
    darkvision: g.darkvisionExtend.reduce((dv, x) => (dv > 0 ? dv + x.extra : x.base), Math.max(sp?.darkvision ?? 0, g.senses.darkvision ?? 0)) || undefined,
    senses: Object.entries({ ...g.senses, ...(sp?.blindsight ? { blindsight: sp.blindsight } : {}) })
      .filter(([k]) => k !== 'darkvision')
      .map(([k, v]) => `${titleCase(k)} ${v} ft`),
    defenses: {
      // Being immune is all you need to know.
      resist: uniq([...g.resist, ...g.resistWhile.filter((x) => FITS[x.while](best.armor, best.shield)).flatMap((x) => x.types), ...magic.flatMap((x) => x.fx.resist)].filter((x) => !immune.includes(x)).map(titleCase)),
      immune: uniq(immune.map(titleCase)),
      conditionImmune: uniq([...g.conditionImmune, ...magic.flatMap((x) => x.fx.conditionImmune)].map(titleCase)),
    },
    applied: g.applied,
    masteries: g.weaponMasteries.map((m) => ({
      ...m,
      carried: invItems.filter((i) => i.weaponCategory).map(kindOf).find((k) => sameKind(k) === sameKind(m.weaponName)),
      entries: (view.data.itemMasteries.find((x) => x.name === m.mastery && x.source === 'XPHB') ?? view.data.itemMasteries.find((x) => x.name === m.mastery))?.entries ?? [],
    })),
    ac,
    acNote,
    gearNotes,
    hpMax,
    hpPerLevel,
    hitDice,
    hitDiceTotal: hitDice,
    attacks,
    profs: {
      armor: uniq([...g.armor].map((x) => (x === 'shield' ? 'Shields' : `${titleCase(x)} armor`))),
      weapons: uniq([...g.weapons].map((x) => weaponProfLabel(x) ?? titleCase(stripTags(x)))),
      tools: uniq([...g.tools].map(titleCase)),
      languages,
    },
    features: g.features,
    reading: (f) => ({ level: classOf(f)?.level ?? totalLevel, find: inMyBooks, without: (heading) => without(f, heading) }),
    speciesUnlocks: unlocks,
    speciesNotes,
    feats,
    spellcasting,
    alwaysSpells,
    slots: slotRes.slots,
    pact: slotRes.pact && slotRes.pact.count ? slotRes.pact : undefined,
    resources,
    limited,
    sneakAttack,
    carry,
    inventory,
    coins,
    classLine,
    speciesLine,
    backgroundLine: a.background?.name ?? '',
    warnings: byStepOrder(a.warnings, char.settings.edition),
  };
}

/** A feature's name on a sheet: "Sneak Attack (3d6)", "Large Form (level 5)" until the character gets it. */
export const featureLabel = (sheet: Pick<Sheet, 'speciesNotes' | 'sneakAttack'>, f: FeatureEntry): string =>
  f.source === 'Species' ? traitLabel(f.name, sheet.speciesNotes) : f.name === 'Sneak Attack' && sheet.sneakAttack ? `${f.name} (${sheet.sneakAttack})` : f.name;
