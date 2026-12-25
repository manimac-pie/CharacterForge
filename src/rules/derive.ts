/* eslint-disable @typescript-eslint/no-explicit-any */
import { type SpeciesSheetNotes, type SpeciesUnlock, speciesSheetNotes, speciesUnlocks } from './speciesUnlocks';
import { customEntity } from '../data/customItem';
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import { ABILITIES, type Ability, type Any, SKILLS, escapeRegExp, mod, parseRef, refOf, signed, titleCase, uniq } from '../data/util';
import type { Character, InventoryItem } from '../model/character';
import { byStepOrder } from '../model/steps';
import { levelIndexInfo } from '../model/levels';
import { type Analysis, analyze, preparesOwn } from './analyze';
import { AC_CALCS } from './foundry';
import { type ClassResource, classResources } from './resources';
import { computeSlots, maxSpellLevel } from './spellcasting';
import type { FeatureEntry, StepId } from './types';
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
  /** A cantrip, not a weapon. */
  cantrip?: boolean;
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
  /** Chosen weapon masteries with the mastery property's rules text. */
  masteries: { weapon: string; weaponName: string; mastery: string; entries: unknown[] }[];
  ac: number;
  /** What it's made of: "Chain Mail + Shield + Defense". */
  acNote: string;
  hpMax: number;
  hpPerLevel: { charLevel: number; cls: string; clsLevel: number; hp: number; method: string }[];
  hitDice: string;
  hitDiceTotal: string;
  attacks: Attack[];
  profs: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  features: FeatureEntry[];
  /** Species traits that unlock at later character levels, and what the sheets say about them at this level. */
  speciesUnlocks: SpeciesUnlock[];
  speciesNotes: SpeciesSheetNotes;
  feats: Any[];
  spellcasting: SpellClassSheet[];
  alwaysSpells: { spell: Any; from: string; note?: string }[];
  slots: number[];
  pact?: { count: number; level: number };
  /** Limited-use class features (Lay on Hands, Rage…) at the current levels. */
  resources: ClassResource[];
  inventory: InventoryItem[];
  coins: { cp: number; sp: number; ep: number; gp: number; pp: number };
  classLine: string;
  speciesLine: string;
  backgroundLine: string;
  warnings: { step: StepId; text: string; spec?: string }[];
}

const SIZE_NAMES: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan', V: 'Varies' };
const DMG_TYPES: Record<string, string> = { B: 'bludgeoning', P: 'piercing', S: 'slashing', N: 'necrotic', R: 'radiant', F: 'fire', C: 'cold', L: 'lightning', T: 'thunder', O: 'force', I: 'poison', A: 'acid', Y: 'psychic' };
const baseType = (t?: string) => (t || '').split('|')[0];
const props = (it: Any): string[] => (it.property ?? []).map((p: any) => (typeof p === 'string' ? p : p?.uid ?? '').split('|')[0]);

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

export function derive(char: Character, view: DataView): Sheet {
  // Pass 1 without scores (for ability totals), pass 2 with scores (prereqs, prepared counts).
  const pass1 = analyze(char, view);
  const prelim = computeScores(char, pass1);
  const scoreMap = Object.fromEntries(ABILITIES.map((a) => [a, prelim[a].score])) as Record<Ability, number>;
  const a = analyze(char, view, scoreMap);
  const abilities = computeScores(char, a);
  const g = a.grants;
  const totalLevel = Math.max(1, char.levels.length);
  const pb = 2 + Math.floor((totalLevel - 1) / 4);
  const m = (ab: Ability) => abilities[ab].mod;

  const saves = Object.fromEntries(ABILITIES.map((ab) => [ab, { prof: g.saves.has(ab), value: m(ab) + (g.saves.has(ab) ? pb : 0) }])) as Sheet['saves'];
  const featNames = g.feats.map((f) => parseRef(f.ref).name.toLowerCase());
  const has = (n: string) => g.features.some((f) => f.name.toLowerCase() === n.toLowerCase());
  const jack = has('Jack of All Trades');
  const skills = SKILLS.map((s) => {
    const prof = g.skills.has(s.name);
    const exp = prof && g.expertise.has(s.name);
    const extra = g.skillBonus.filter((b) => b.skill === s.name).reduce((sum, b) => sum + Math.max(1, m(b.ability)), 0);
    const value = m(s.ability) + (exp ? pb * 2 : prof ? pb : jack ? Math.floor(pb / 2) : 0) + extra;
    return { name: s.name, ability: s.ability, prof, expertise: exp, value };
  });
  const perception = skills.find((s) => s.name === 'perception')!.value;

  // Species basics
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
  modes.walk = Math.max(0, modes.walk + g.speedBonus);
  for (const [k, v] of Object.entries(g.speeds)) modes[k] = Math.max(modes[k] ?? 0, v === 'walk' ? modes.walk : v);
  for (const k of Object.keys(modes)) if (modes[k] === -1) modes[k] = modes.walk;
  const speed = Object.entries(modes)
    .filter(([, v]) => v > 0)
    .sort(([a], [b]) => (a === 'walk' ? -1 : b === 'walk' ? 1 : a.localeCompare(b)))
    .map(([k, v]) => `${k === 'walk' ? '' : `${k} `}${v} ft`)
    .join(', ');
  const sizeChoice = char.choices['species:size']?.[0];
  const size = SIZE_NAMES[sizeChoice ?? sp?.size?.[0] ?? 'M'] ?? 'Medium';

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

  // Inventory
  const inventory: InventoryItem[] = [...a.gear.items, ...char.equipment.extra];
  // The character stores how far their coins differ from what the starting equipment gives (less, once spent).
  const start = startingCoins(a.gear.cp);
  const coins = Object.fromEntries(COIN_KINDS.map((k) => [k, Math.max(0, char.equipment.coins[k] + start[k])])) as Sheet['coins'];
  const invItems = inventory.map((i) => (i.ref ? view.findItem(i.ref) : customEntity(i))).filter(Boolean) as Any[];

  // AC
  const armors = invItems.filter((i) => ['LA', 'MA', 'HA'].includes(baseType(i.type)));
  // Magic weapons add their own bonus ("+1 Longsword").
  const plus = (i: Any, k: string) => Number(i[k]) || 0;
  const shields = invItems.filter((i) => baseType(i.type) === 'S');
  const hasShield = shields.length > 0;
  const dex = m('dex');
  const shield = shields.map((i) => ({ name: i.name as string, ac: wornAc(i, dex, g.mediumDexMax) })).sort((x, y) => y.ac - x.ac)[0];
  const shieldBonus = Math.max(0, shield?.ac ?? 0);
  // Unarmored formulas (Unarmored Defense, Draconic Resilience, Dragon Hide…) come from the data and the override table.
  const candidates: { ac: number; note: string; shieldOk: boolean; worn?: 'armored' | 'heavy' }[] = [{ ac: 10 + dex, note: 'Unarmored', shieldOk: true }];
  for (const calc of g.acCalcs) {
    const c = AC_CALCS[calc];
    if (!c || (!c.shield && hasShield)) continue;
    candidates.push({ ac: c.base + c.abilities.reduce((sum, ab) => sum + m(ab), 0), note: c.label, shieldOk: c.shield });
  }
  for (const ar of armors) {
    const t = baseType(ar.type);
    const armoredBonus = g.acBonusArmored + (t === 'HA' ? g.acBonusHeavy : 0);
    candidates.push({ ac: wornAc(ar, dex, g.mediumDexMax) + armoredBonus, note: ar.name, shieldOk: true, worn: t === 'HA' ? 'heavy' : 'armored' });
  }
  const scored = candidates.map((c) => ({ ...c, total: c.ac + (hasShield && c.shieldOk ? shieldBonus : 0) }));
  const best = scored.sort((x, y) => y.total - x.total)[0];
  const ac = best.total + g.acBonus;
  const acBonuses = g.acBonusFrom.filter((b) => b.while === 'always' || (best.worn && (b.while === 'armored' || best.worn === 'heavy')));
  // "Defense feat" and "Fighter 1: Defense" are both just "Defense" here.
  const acNote = uniq([best.note, ...(hasShield && best.shieldOk ? [shield.name] : []), ...acBonuses.map((b) => b.from.replace(/^.*: /, '').replace(/ feat$/, ''))]).join(' + ');

  // Attacks
  // A magic weapon counts as the weapon it's made from (a "+1 Longsword" is a longsword).
  const kindOf = (w: Any): string => (w._base || w.baseItem ? (view.findItem(w._base ?? w.baseItem)?.name ?? w.name) : w.name);
  const weaponProf = (w: Any) => isWeaponProficient(g.weapons, { ...w, name: kindOf(w) });
  const archery = g.optionalFeatures.some((o) => /^archery\|/i.test(o.ref)) || featNames.includes('archery');
  const attacks: Attack[] = [];
  for (const w of invItems.filter((i, idx, arr) => i.weaponCategory && arr.indexOf(i) === idx)) {
    const ranged = baseType(w.type) === 'R';
    const finesse = props(w).includes('F');
    const abMod = ranged ? dex : finesse ? Math.max(m('str'), dex) : m('str');
    const bonus = abMod + (weaponProf(w) ? pb : 0) + (ranged && archery ? 2 : 0) + plus(w, 'bonusWeapon') + plus(w, 'bonusWeaponAttack');
    const dmgPlus = abMod + plus(w, 'bonusWeapon') + plus(w, 'bonusWeaponDamage');
    const dmgMod = dmgPlus !== 0 ? ` ${dmgPlus > 0 ? '+' : '−'} ${Math.abs(dmgPlus)}` : '';
    const mastery = g.weaponMasteries.find((m) => m.weaponName.toLowerCase() === kindOf(w).toLowerCase())?.mastery;
    attacks.push({
      name: w.name,
      bonus: signed(bonus),
      damage: w.dmg1 ? `${w.dmg1}${dmgMod} ${DMG_TYPES[w.dmgType] ?? ''}`.trim() : '',
      notes: [
        w.range ? `range ${w.range}` : '',
        props(w).includes('V') && w.dmg2 ? `versatile ${w.dmg2}` : '',
        mastery ? `mastery: ${mastery}` : '',
      ]
        .filter(Boolean)
        .join(', '),
    });
  }

  // Spellcasting
  const spellcasting: SpellClassSheet[] = [];
  for (const st of a.classes) {
    if (!st.caster?.ability) continue;
    const ab = st.caster.ability as Ability;
    const pick = (suffix: string) => (char.choices[`spells:${st.ref}:${suffix}`] ?? []).map((r) => view.findSpell(r)).filter(Boolean) as Any[];
    const cantrips = pick('cantrips');
    const book = [...pick('book'), ...(g.bookSpells.filter((x) => x.cls === st.ref).map((x) => view.findSpell(x.ref)).filter(Boolean) as Any[])];
    const known = pick('known');
    const prepared = pick('prepared');
    const spellbook = book.length > 0 || a.specs.some((s) => s.id === `spells:${st.ref}:book`);
    const list = spellbook ? book : known.length ? known : prepared;
    if (!cantrips.length && !list.length && maxSpellLevel(st.caster, st.level) === 0) continue;
    spellcasting.push({
      ref: st.ref,
      name: st.sub && !st.cls.casterProgression ? `${st.cls.name} (${st.sub.shortName ?? st.sub.name})` : st.cls.name,
      ability: ab,
      dc: 8 + pb + m(ab),
      attack: pb + m(ab),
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
      return { spell: view.findSpell(r), from: s.from, note: s.note };
    })
    .filter((s) => s.spell) as Sheet['alwaysSpells'];

  // Cantrip attacks
  for (const sc of spellcasting) {
    for (const c of sc.cantrips) {
      const dmg = c.scalingLevelDice?.scaling;
      if (!dmg) continue;
      const tiers = Object.entries(dmg as Record<string, string>).filter(([lv]) => Number(lv) <= totalLevel);
      const die = tiers.length ? tiers[tiers.length - 1][1] : '';
      attacks.push({
        name: c.name,
        bonus: c.spellAttack ? signed(sc.attack) : `DC ${sc.dc}`,
        damage: `${die} ${(c.damageInflict ?? []).join('/')}`.trim(),
        notes: c.savingThrow ? `${titleCase(c.savingThrow[0])} save` : undefined,
        cantrip: true,
      });
    }
  }

  // Lines
  const classLine = a.classes.map((c) => `${c.cls.name} ${c.level}${c.sub ? ` (${c.sub.shortName ?? c.sub.name})` : ''}`).join(' / ');
  const variantName = sp?._subraceName ?? (sp?._versionOf ? String(sp.name).replace(new RegExp(`^${escapeRegExp(sp._versionOf)}[;,]?\\s*`), '') : '');
  const speciesLine = sp ? `${a.speciesBase?.name ?? sp.name}${variantName ? ` (${variantName})` : ''}` : '';
  const feats = g.feats.map((f) => view.findFeat(f.ref)).filter(Boolean) as Any[];

  const languages = uniq([...g.languages].map(titleCase)).sort();
  const unlocks = speciesUnlocks(view, char);
  return {
    analysis: a,
    abilities,
    totalLevel: char.levels.length,
    profBonus: pb,
    saves,
    skills,
    passivePerception: 10 + perception,
    initiative: dex + g.initBonus + (featNames.includes('alert') ? (feats.find((f) => f.name === 'Alert')?.source === 'XPHB' ? pb : 5) : 0),
    speed,
    size,
    darkvision: g.darkvisionExtend.reduce((dv, x) => (dv > 0 ? dv + x.extra : x.base), Math.max(sp?.darkvision ?? 0, g.senses.darkvision ?? 0)) || undefined,
    senses: Object.entries({ ...g.senses, ...(sp?.blindsight ? { blindsight: sp.blindsight } : {}) })
      .filter(([k]) => k !== 'darkvision')
      .map(([k, v]) => `${titleCase(k)} ${v} ft`),
    defenses: {
      resist: [...g.resist].map(titleCase),
      immune: [...g.immune].map(titleCase),
      conditionImmune: [...g.conditionImmune].map(titleCase),
    },
    applied: g.applied,
    masteries: g.weaponMasteries.map((m) => ({
      ...m,
      entries: (view.data.itemMasteries.find((x) => x.name === m.mastery && x.source === 'XPHB') ?? view.data.itemMasteries.find((x) => x.name === m.mastery))?.entries ?? [],
    })),
    ac,
    acNote,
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
    speciesUnlocks: unlocks,
    speciesNotes: speciesSheetNotes(unlocks, Math.max(1, char.levels.length)),
    feats,
    spellcasting,
    alwaysSpells,
    slots: slotRes.slots,
    pact: slotRes.pact && slotRes.pact.count ? slotRes.pact : undefined,
    resources: classResources(a.classes, Object.fromEntries(ABILITIES.map((ab) => [ab, m(ab)])) as Record<Ability, number>),
    inventory,
    coins,
    classLine,
    speciesLine,
    backgroundLine: a.background?.name ?? '',
    warnings: byStepOrder(a.warnings, char.settings.edition),
  };
}
