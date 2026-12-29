/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The rules walker. Given a Character (choices only) and the filtered data view, it
 * produces:
 *   - every ChoiceSpec the user can/should fill in (grouped per wizard step)
 *   - the Grants that result from fixed features + the user's current selections
 *   - the feature list, class states and warnings
 * It is pure and fast enough to run on every render.
 */
import { beastCr, canFly, crValue } from '../data/beasts';
import { refEntity } from '../data/featureRefs';
import { classFeatureKey, parseClassFeatureRef, parseSubclassFeatureRef, subclassFeatureKey } from '../data/loader';
import { fillItemText } from '../data/magicItems';
import { stripTags } from '../data/tags';
import type { DataView } from '../data/view';
import { ABILITIES, ABILITY_NAMES, type Ability, type Any, SKILL_NAMES, clone, escapeRegExp, lcKey, mod, parseRef, refOf, titleCase, uniq } from '../data/util';
import type { Character } from '../model/character';
import { classLevel, classOrder } from '../model/levels';
import { type CasterInfo, casterInfo, classSpellList, onClassList, progressionAt, resolveSpell, spellCounts, spellbookCaps, spellsWithoutClass } from './spellcasting';
import { type AbilityIncrease, type ChoiceSpec, type Grants, type Option, type StepId, emptyGrants, picksNeeded } from './types';
import { isWeaponProficient, weaponProps } from './weapons';
import { anyToolUniverse, languageNames, skillOptions, stringOptions } from './universe';
import { type TextProfs, traitArmor, traitProfs, traitStrikes } from './speciesText';
import { equipmentChoices, type StartingGear } from './equipment';
import {
  CLASS_FEATURE_OVERRIDES,
  FEAT_OVERRIDES,
  OPTIONAL_FEATURE_OVERRIDES,
  type Override,
  type Pick,
  SIDEKICK_ROLES,
  SPECIES_TRAIT_OVERRIDES,
  SUBCLASS_FEATURE_OVERRIDES,
  type WeaponPick,
  classOverrideKey,
  subclassOverrideKey,
  withOverride,
} from './featureEffects';
import { type FormulaEnv, applyChanges, isPassive, scaleFromClass } from './foundry';

export interface ClassState {
  ref: string;
  cls: Any;
  sub?: Any;
  level: number;
  isFirst: boolean;
  subclassLevel?: number;
  caster?: CasterInfo;
}

export interface Analysis {
  specs: ChoiceSpec[];
  grants: Grants;
  species?: Any;
  speciesBase?: Any;
  background?: Any;
  classes: ClassState[];
  totalLevel: number;
  /** `spec`: the choice that resolves it, which clicking the to-do jumps to. */
  warnings: { step: StepId; text: string; spec?: string }[];
  gear: StartingGear;
}

interface Ctx {
  char: Character;
  view: DataView;
  specs: ChoiceSpec[];
  g: Grants;
  warnings: { step: StepId; text: string; spec?: string }[];
  scores?: Record<Ability, number>;
  totalLevel: number;
  depth: number;
  /** Has the Spellcasting or Pact Magic feature. */
  hasCasting: boolean;
  /** Has the Fighting Style feature. */
  hasStyle: boolean;
  species?: Any;
  /** Its lineage or subrace still has to be picked. */
  openSpecies?: boolean;
  env: FormulaEnv;
  /** Spells that species, backgrounds and feats add to every class's spell list. */
  listSpells: Set<string>;
  /** Where each proficiency came from: fixed grants and choices (used to flag duplicates). */
  profSrc: { cat: string; value: string; owner: string; label: string; step: StepId }[];
  /** What a fixed grant may be swapped for when you already have it, if its text limits that (by profSrc owner). */
  insteadFrom: Map<string, string[]>;
  /** Grants that depend on everything else the character has; run once all of it is known. */
  late: (() => void)[];
  /** What was picked in choices that can't repeat each other, by group (a ranger's favored enemies). */
  taken: Map<string, string[]>;
  /** The choices of weapons to use the mastery property of, with the class or feat each comes from. */
  masterySpecs: { spec: ChoiceSpec; from: string }[];
  /** Feats a species or background gives outright. */
  fixedFeats: Any[];
  /** What you may take again only with another pick (Magic Initiate's spell list, Agonizing Blast's cantrip): each one taken, with its pick if fixed, or the choice of it. */
  listFeats: { feat: string; list?: string; alt: string }[];
}

/* ------------------------------------------------------------------ helpers */

function selected(ctx: Ctx, spec: ChoiceSpec): string[] {
  const vals = ctx.char.choices[spec.id] ?? [];
  const valid = new Set(spec.options.map((o) => o.value));
  const bad = vals.filter((v) => v && !valid.has(v));
  // Weighted picks are positional (index i gets weights[i]); keep empty slots in place.
  const ok = spec.weights ? vals.slice(0, spec.count).map((v) => (valid.has(v) ? v : '')) : vals.filter((v) => valid.has(v)).slice(0, spec.count);
  const over = vals.filter((v) => valid.has(v)).length - spec.count;
  if (over > 0 && !spec.weights) ctx.warnings.push({ step: spec.step, text: `${spec.section}: remove ${over} (${spec.label})`, spec: spec.id });
  if (bad.length) ctx.warnings.push({ step: spec.step, text: `${spec.section}: "${bad.map(labelOfValue).join(', ')}" is no longer available`, spec: spec.id });
  return ok;
}

function labelOfValue(v: string): string {
  return v.split('|')[0];
}

function addSpec(ctx: Ctx, spec: ChoiceSpec): string[] {
  if (!spec.options.length || spec.count <= 0) return [];
  ctx.specs.push(spec);
  const vals = selected(ctx, spec);
  if (!spec.optional && vals.filter(Boolean).length < picksNeeded(spec)) {
    ctx.warnings.push({ step: spec.step, text: `${spec.section}: ${spec.label}`, spec: spec.id });
  }
  return vals;
}

const abilityOptions = (from: readonly string[] = ABILITIES): Option[] =>
  from.map((a) => ({ value: a, label: ABILITY_NAMES[a as Ability] ?? a }));

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** What a set's "choose" part asks for: the abilities to pick from and the amount each pick gets. */
function increaseOf(set: Any, id: string): AbilityIncrease | undefined {
  const ch = set.choose;
  if (!ch) return undefined;
  const from: string[] = ch.weighted?.from ?? ch.from ?? [...ABILITIES];
  const weights: number[] = ch.weighted?.weights ?? Array(ch.count ?? 1).fill(ch.amount ?? 1);
  return { id, weights, from, all: weights.length >= from.length && weights.every((w) => w === weights[0]) };
}

/** +2 and +1, or +1 three times, wherever you like. */
const ANY_INCREASE = [[2, 1], [1, 1, 1]].map((weights) => ({ choose: { weighted: { from: [...ABILITIES], weights } } }));

/** "+2 to one ability", "+1 to all three", "+2 and +1". `list`: also name the abilities. */
function describeAbilitySet(set: Any, list: boolean): string {
  const parts: string[] = [];
  for (const a of ABILITIES) if (typeof set[a] === 'number') parts.push(`${a.toUpperCase()} ${set[a] >= 0 ? '+' : ''}${set[a]}`);
  const inc = increaseOf(set, '');
  if (inc) {
    const { weights, from, all } = inc;
    const n = COUNT_WORDS[weights.length] ?? weights.length;
    const same = weights.every((w) => w === weights[0]);
    const what = !same ? weights.map((w) => `+${w}`).join(' and ') : all ? `+${weights[0]} to all ${n}` : `+${weights[0]} to ${n} ${weights.length === 1 ? 'ability' : 'abilities'}`;
    parts.push(what + (list ? ` (${from.map((x) => x.toUpperCase()).join(', ')})` : ''));
  }
  return parts.join(', ') || 'No increase';
}

/* --------------------------------------------------------- ability bonuses */

function abilityChoices(ctx: Ctx, id: string, step: StepId, section: string, sets: any[] | undefined, from: string, cap = 20): Ability[] {
  if (!Array.isArray(sets) || !sets.length) return [];
  let set = sets[0];
  if (sets.length > 1) {
    const pools = new Set(sets.map((s) => increaseOf(s, '')?.from.join() ?? ''));
    const alt = addSpec(ctx, {
      id: `${id}:alt`,
      step,
      section,
      label: 'Increase your ability scores',
      count: 1,
      kind: 'alt',
      options: sets.map((s, i) => ({ value: String(i), label: describeAbilitySet(s, pools.size > 1), increase: increaseOf(s, `${id}:pick`) })),
    });
    if (!alt.length) return [];
    set = sets[Number(alt[0])];
  }
  const picked: Ability[] = [];
  for (const a of ABILITIES) if (typeof set[a] === 'number') ctx.g.abilityBonus.push({ ability: a, amount: set[a], from, cap });
  const ch = set.choose;
  // Nothing to decide when every listed ability gets the same bonus (2024 backgrounds: +1/+1/+1 to its three abilities).
  const inc = increaseOf(set, `${id}:pick`);
  if (inc?.all) {
    for (const a of inc.from) {
      ctx.g.abilityBonus.push({ ability: a as Ability, amount: inc.weights[0], from, cap });
      picked.push(a as Ability);
    }
  } else if (ch?.weighted) {
    const weights: number[] = ch.weighted.weights;
    const vals = addSpec(ctx, {
      id: `${id}:pick`,
      step,
      section,
      label: `Assign ${weights.map((w) => `+${w}`).join(', ')}`,
      count: weights.length,
      weights,
      kind: 'ability',
      options: abilityOptions(ch.weighted.from),
    });
    vals.forEach((a, i) => {
      if (!a) return;
      ctx.g.abilityBonus.push({ ability: a as Ability, amount: weights[i] ?? 1, from, cap });
      picked.push(a as Ability);
    });
  } else if (ch) {
    const count = ch.count ?? 1;
    const amount = ch.amount ?? 1;
    const vals = addSpec(ctx, {
      id: `${id}:pick`,
      step,
      section,
      label: count === 1 ? `Increase one ability by ${amount}` : `Increase ${count} abilities by ${amount}`,
      count,
      weights: Array(count).fill(amount),
      kind: 'ability',
      options: abilityOptions(ch.from ?? ABILITIES),
      // Resilient (2024): "one ability in which you lack saving throw proficiency"
      ...(/lack saving throw proficiency/i.test(ch.entry ?? '') ? profTag('save') : {}),
    });
    vals.forEach((a) => {
      if (!a) return;
      ctx.g.abilityBonus.push({ ability: a as Ability, amount, from, cap });
      picked.push(a as Ability);
    });
  }
  return picked;
}

/* ------------------------------------------------------------ proficiencies */

type ProfCat = 'skill' | 'tool' | 'language' | 'weapon' | 'armor' | 'save' | 'expertise';

const CAT_LABEL: Record<ProfCat, [string, string]> = {
  skill: ['skill', 'skills'],
  tool: ['tool', 'tools'],
  language: ['language', 'languages'],
  weapon: ['weapon', 'weapons'],
  armor: ['armor', 'armor'],
  save: ['saving throw', 'saving throws'],
  expertise: ['skill for Expertise', 'skills for Expertise'],
};

function grantSet(g: Grants, cat: ProfCat): Set<string> {
  switch (cat) {
    case 'skill':
      return g.skills;
    case 'tool':
      return g.tools;
    case 'language':
      return g.languages;
    case 'weapon':
      return g.weapons;
    case 'armor':
      return g.armor;
    case 'save':
      return g.saves as Set<string>;
    case 'expertise':
      return g.expertise;
  }
}

function normProf(cat: ProfCat, key: string): string {
  const k = stripTags(key).split('|')[0].trim();
  if (cat === 'language') return titleCase(k);
  if (cat === 'armor') {
    if (/shield/i.test(k)) return 'shield';
    return k.toLowerCase().replace(/ armor$/, '');
  }
  return k.toLowerCase();
}

function universe(ctx: Ctx, cat: ProfCat, key: string): string[] {
  switch (cat) {
    case 'skill':
      return SKILL_NAMES;
    case 'language':
      if (key === 'anyStandard') return languageNames(ctx.view, 'standard');
      if (key === 'anyExotic') return languageNames(ctx.view, 'exotic');
      return languageNames(ctx.view, 'any');
    case 'tool':
      return anyToolUniverse(ctx.view, key) ?? anyToolUniverse(ctx.view, 'anyTool')!;
    case 'save':
      return [...ABILITIES];
    case 'armor':
      return ['light', 'medium', 'heavy', 'shield'];
    case 'weapon':
      return ['simple', 'martial'];
    case 'expertise':
      return SKILL_NAMES;
  }
}

function optionsFor(cat: ProfCat, list: string[]): Option[] {
  if (cat === 'skill') return skillOptions(list);
  if (cat === 'expertise') return skillOptions(list).map((o) => ({ ...o, detail: g_current?.skills.has(o.value) ? undefined : 'not proficient' }));
  if (cat === 'save') return abilityOptions(list);
  if (cat === 'language') return list.map((l) => ({ value: titleCase(l), label: titleCase(l) }));
  return stringOptions(list);
}

function describeBlock(block: Any): string {
  return Object.entries(block)
    .map(([k, v]) => {
      if (k === 'choose') return `choose ${(v as Any).count ?? 1}`;
      if (k.startsWith('any')) {
        const what = k.replace(/^any/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase() || 'any';
        return `${typeof v === 'number' ? v : 1} ${what}${typeof v === 'number' && v > 1 ? 's' : ''} of your choice`;
      }
      return titleCase(normProf('tool', k));
    })
    .join(' + ');
}

/** The grants of the analysis currently running (used to mark non-proficient skills in Expertise pickers). */
let g_current: Grants | undefined;

function profChoices(ctx: Ctx, id: string, step: StepId, section: string, blocks: any[] | undefined, cat: ProfCat, upgrade?: string): string[] {
  if (!Array.isArray(blocks) || !blocks.length) return [];
  // "Arcana, or History, or …" (Scholar) is one pick from a list, so it gets the usual proficiency checks.
  if (cat === 'expertise' && blocks.length > 1 && blocks.every((b) => Object.keys(b).length === 1 && Object.values(b)[0] === true))
    blocks = [{ choose: { from: blocks.map((b) => Object.keys(b)[0]) } }];
  let block = blocks[0];
  if (blocks.length > 1) {
    const alt = addSpec(ctx, {
      id: `${id}:alt`,
      step,
      section,
      label: `Choose a ${CAT_LABEL[cat][0]} option`,
      count: 1,
      kind: 'alt',
      options: blocks.map((b, i) => ({ value: String(i), label: describeBlock(b) })),
    });
    if (!alt.length) return [];
    block = blocks[Number(alt[0])];
  }
  const set = grantSet(ctx.g, cat);
  const out: string[] = [];
  let n = 0;
  for (const [k, v] of Object.entries(block as Any)) {
    if (k === 'choose') {
      const ch = v as Any;
      const from: string[] = (ch.from ?? []).map((x: any) => (typeof x === 'string' ? x : x?.name ?? '')).filter(Boolean);
      const expanded = from.flatMap((x) => (x.startsWith('any') ? universe(ctx, cat, x) : [normProf(cat, x)]));
      const count = ch.count ?? 1;
      const vals = addSpec(ctx, {
        id: `${id}:${cat}:${n++}`,
        step,
        section,
        label: `Choose ${count} ${CAT_LABEL[cat][count === 1 ? 0 : 1]}`,
        count,
        kind: cat === 'skill' || cat === 'tool' || cat === 'language' ? cat : cat === 'expertise' ? 'skill' : 'generic',
        options: optionsFor(cat, uniq(expanded)),
        ...profTag(cat),
        ...(upgrade ? { upgrade } : {}),
      });
      vals.forEach((x) => set.add(x));
      recordProfs(ctx, cat, vals, `${id}:${cat}:${n - 1}`, section, step);
      out.push(...vals);
    } else if (k.startsWith('any') || k === 'other') {
      const count = typeof v === 'number' ? v : 1;
      const vals = addSpec(ctx, {
        id: `${id}:${cat}:${n++}`,
        step,
        section,
        label: `Choose ${count} ${CAT_LABEL[cat][count === 1 ? 0 : 1]}${k !== 'any' && k !== 'other' ? ` (${k.replace(/^any/, '').replace(/([A-Z])/g, ' $1').trim().toLowerCase()})` : ''}`,
        count,
        kind: cat === 'skill' || cat === 'tool' || cat === 'language' ? cat : cat === 'expertise' ? 'skill' : 'generic',
        options: optionsFor(cat, universe(ctx, cat, k)),
        ...profTag(cat),
      });
      vals.forEach((x) => set.add(x));
      recordProfs(ctx, cat, vals, `${id}:${cat}:${n - 1}`, section, step);
      out.push(...vals);
    } else if (v) {
      const p = normProf(cat, k);
      set.add(p);
      out.push(p);
      recordProfs(ctx, cat, [p], `fixed:${id}`, section, step);
    }
  }
  return out;
}

/**
 * "You gain proficiency in Wisdom saving throws. If you already have this proficiency, you instead gain
 * Intelligence or Charisma" (Iron Mind, Elegant Courtier): automatic, with a choice only when you already have it.
 */
function saveProfs(ctx: Ctx, id: string, step: StepId, section: string, blocks: any[] | undefined, from: string) {
  const [first, instead] = blocks ?? [];
  const fixed = Object.keys(first ?? {});
  if (blocks?.length !== 2 || !instead.choose || !fixed.every((k) => first[k] === true)) {
    profChoices(ctx, id, step, section, blocks, 'save');
    return;
  }
  ctx.late.push(() => {
    const got = profChoices(ctx, id, step, section, [fixed.every((a) => ctx.g.saves.has(a as Ability)) ? instead : first], 'save');
    if (got.length) ctx.g.applied.push({ from, text: `Saving throws: ${got.map((a) => a.toUpperCase()).join(', ')}` });
  });
}

/** One pick across several kinds of proficiency; option values are prefixed "skill:" / "tool:" / "lang:". */
function mixedProfs(ctx: Ctx, id: string, step: StepId, section: string, label: string, count: number, options: Option[]) {
  const vals = addSpec(ctx, { id, step, section, label, count, kind: 'generic', options, profCat: 'mixed' });
  for (const v of vals) {
    const [t, name] = v.split(':');
    const cat = t === 'lang' ? 'language' : (t as 'skill' | 'tool');
    grantSet(ctx.g, cat).add(name);
    recordProfs(ctx, cat, [name], id, section, step);
  }
}

const mixedSkill = (o: Option): Option => ({ ...o, value: `skill:${o.value}` });
const mixedTool = (t: string): Option => ({ value: `tool:${t}`, label: titleCase(t) });

/** "Any combination of three skills or tools" (Skilled, Githyanki). */
function skillToolChoices(ctx: Ctx, id: string, step: StepId, section: string, blocks: any[] | undefined) {
  const ch = blocks?.[0]?.choose?.[0];
  if (!ch) return;
  const count = ch.count ?? 1;
  const opts: Option[] = [];
  if (ch.from?.includes('anySkill')) opts.push(...skillOptions().map(mixedSkill));
  if (ch.from?.includes('anyTool')) opts.push(...universe(ctx, 'tool', 'anyTool').map(mixedTool));
  if (ch.from?.includes('anyLanguage')) opts.push(...languageNames(ctx.view).map((l) => ({ value: `lang:${l}`, label: l })));
  const kinds = [ch.from?.includes('anySkill') && 'skill', ch.from?.includes('anyTool') && 'tool', ch.from?.includes('anyLanguage') && 'language'].filter(Boolean) as string[];
  mixedProfs(ctx, id, step, section, `Choose ${count} ${kinds.map((k) => (count === 1 ? k : `${k}s`)).join(' or ')}`, count, opts);
}

/** Proficiencies read from a species trait's text (see speciesText.ts). */
function textProfChoices(ctx: Ctx, id: string, step: StepId, section: string, list: TextProfs[]) {
  list.forEach(({ mode, parts }, i) => {
    if (mode === 'or') {
      const opts = parts.flatMap((p) => {
        const names = p.choose ? p.choose.from.flatMap((x) => (x.startsWith('any') ? universe(ctx, p.cat, x) : [x])) : p.fixed!;
        return p.cat === 'skill' ? skillOptions(names).map(mixedSkill) : names.map(mixedTool);
      });
      mixedProfs(ctx, `${id}:${i}`, step, section, 'Choose 1 skill or tool', 1, opts);
    } else
      parts.forEach((p, j) => {
        const block = p.choose ? { choose: p.choose } : Object.fromEntries(p.fixed!.map((x) => [x, true]));
        profChoices(ctx, `${id}:${i}:${j}`, step, section, [block], p.cat);
      });
  });
}

const PROF_CATS = new Set(['skill', 'tool', 'language', 'save', 'expertise']);
function profTag(cat: ProfCat): Partial<ChoiceSpec> {
  return PROF_CATS.has(cat) ? { profCat: cat as ChoiceSpec['profCat'] } : {};
}

function recordProfs(ctx: Ctx, cat: string, values: string[], owner: string, label: string, step: StepId) {
  if (!PROF_CATS.has(cat)) return;
  // Name the actual source: "Sage" instead of "Background", "Half-Orc" instead of "Species".
  const named =
    label === 'Background' ? ctx.view.findBackground(ctx.char.background)?.name ?? label : label === 'Species' ? ctx.view.findRace(ctx.char.species)?.name ?? label : label.replace(/: starting proficiencies$/, '');
  for (const v of values) if (v) ctx.profSrc.push({ cat, value: v.toLowerCase(), owner, label: named, step });
}

/** "skill:arcana" → ['skill', 'arcana'] for mixed choices; otherwise [cat, value]. */
function splitProf(cat: NonNullable<ChoiceSpec['profCat']>, value: string): [string, string] {
  if (cat !== 'mixed') return [cat, value.toLowerCase()];
  const [t, v] = value.split(':');
  return [t === 'lang' ? 'language' : t, (v ?? '').toLowerCase()];
}

/**
 * The character level a proficiency, or a choice of one, came at (read from its id). What you can swap when
 * you level up (invocations and the like) counts as the newest.
 */
function gainedAt(ctx: Ctx, owner: string): number {
  if (/^(?:fixed:)?dup:/.test(owner)) return Infinity;
  const m = /^(?:fixed:)?(?:cls|sub|spells):([^:>]+):(?:L(\d+):|(start|mc):)?/.exec(owner);
  if (!m) return 1; // species, background
  const at = m[3] ? 1 : Number(m[2]);
  if (!at) return Infinity;
  let n = 0;
  return ctx.char.levels.findIndex((l) => l.cls === m[1] && ++n === at) + 1 || 1;
}

/** Where else a choice's option comes from, and which of those you had before making the choice. */
function profClash(ctx: Ctx) {
  const order = new Map(ctx.specs.map((s, i) => [s.id, i]));
  const earlier = (owner: string, specId: string) =>
    owner.startsWith('fixed:') ? gainedAt(ctx, owner) <= gainedAt(ctx, specId) : (order.get(owner) ?? 1e9) < (order.get(specId) ?? 0);
  const others = (spec: ChoiceSpec, value: string) => {
    const [cat, val] = splitProf(spec.profCat!, value);
    return ctx.profSrc.filter((r) => r.cat === cat && r.value === val && r.owner !== spec.id);
  };
  return { earlier, others, had: (spec: ChoiceSpec, value: string) => others(spec, value).find((r) => earlier(r.owner, spec.id)) };
}

/**
 * Two sources of the same skill or tool: optionally pick a different one instead (PHB: "he or she can choose a different
 * proficiency of the same kind"). Languages only when the feature says so. One of the two can be a pick you made at an
 * earlier level, in the 2014 rules or when the feature says so.
 */
function offerReplacements(ctx: Ctx) {
  const fixed = ctx.profSrc.filter((r) => r.owner.startsWith('fixed:') && (r.cat === 'skill' || r.cat === 'tool' || (r.cat === 'language' && ctx.insteadFrom.has(r.owner))));
  if (fixed.some((r) => r.cat === 'language')) fixed.unshift(...ctx.profSrc.filter((r) => r.cat === 'language' && r.owner.startsWith('fixed:') && !ctx.insteadFrom.has(r.owner)));
  const seen = new Map<string, (typeof fixed)[number]>();
  const offered = new Set<string>();
  for (const r of fixed) {
    const key = `${r.cat}:${r.value}`;
    const covered = ctx.insteadFrom.has(r.owner) || (ctx.char.settings.edition === '2014' && r.cat !== 'language');
    const picked = covered && ctx.profSrc.find((p) => p.cat === r.cat && p.value === r.value && !p.owner.startsWith('fixed:') && gainedAt(ctx, p.owner) < gainedAt(ctx, r.owner));
    const first = seen.get(key) ?? (picked || undefined);
    if (!seen.has(key)) seen.set(key, r);
    if (!first || first.owner === r.owner || offered.has(key)) continue;
    offered.add(key);
    const cat = r.cat as 'skill' | 'tool' | 'language';
    const from = ctx.insteadFrom.get(r.owner) ?? ctx.insteadFrom.get(first.owner) ?? (cat === 'skill' ? SKILL_NAMES : universe(ctx, 'tool', 'anyTool'));
    replacement(ctx, {
      id: `dup:${key}`,
      step: r.step,
      section: 'Duplicate proficiencies',
      label: `${titleCase(r.value)} comes from both ${first.label} and ${r.label}, so you may choose a different ${cat} instead`,
      count: 1,
      optional: true,
      kind: cat,
      profCat: cat,
      options: optionsFor(cat, from),
    });
  }
}

/**
 * 2014, the same rule for a feature that lets you choose from a short list: other skills or tools take the place of
 * the ones you already had, once there's nothing else left on the list (or you picked one for its Expertise).
 */
function fillShortLists(ctx: Ctx) {
  if (ctx.char.settings.edition !== '2014') return;
  const { others, had } = profClash(ctx);
  for (const spec of [...ctx.specs]) {
    const cat = spec.profCat;
    if ((cat !== 'skill' && cat !== 'tool') || spec.optional || spec.upgrade) continue;
    const mine = (ctx.char.choices[spec.id] ?? []).filter((v) => spec.options.some((o) => o.value === v));
    const twice = mine.filter((v) => had(spec, v));
    const left = spec.options.filter((o) => (mine.includes(o.value) ? !twice.includes(o.value) : !others(spec, o.value).length)).length;
    const count = spec.doubles ? twice.length : spec.count - left;
    if (count <= 0) continue;
    const why = spec.doubles ? `you already had ${twice.map((v) => spec.options.find((o) => o.value === v)!.label).join(' and ')}` : 'you already have the others on the list';
    const all = optionsFor(cat, cat === 'skill' ? SKILL_NAMES : universe(ctx, 'tool', 'anyTool'));
    replacement(ctx, {
      id: `${spec.id}:instead`,
      step: spec.step,
      section: spec.section,
      label: `Choose ${count} different ${CAT_LABEL[cat][count === 1 ? 0 : 1]}, because ${why}`,
      count,
      kind: cat,
      profCat: cat,
      options: all.filter((o) => spec.doubles || !spec.options.some((x) => x.value === o.value)),
    });
  }
}

/** A choice of something else in place of a proficiency you'd have twice, unless you have everything already. */
function replacement(ctx: Ctx, spec: ChoiceSpec) {
  const cat = spec.kind as 'skill' | 'tool' | 'language';
  const have = grantSet(ctx.g, cat);
  const mine = ctx.char.choices[spec.id] ?? [];
  const options = spec.options.map((o) => (have.has(o.value) && !mine.includes(o.value) ? { ...o, disabled: true, detail: 'already proficient' } : o));
  if (options.every((o) => o.disabled)) return;
  const vals = addSpec(ctx, { ...spec, options });
  vals.forEach((v) => have.add(v));
  recordProfs(ctx, cat, vals, spec.id, spec.section, spec.step);
}

/**
 * Proficiencies don't stack: grey out options you already have from elsewhere, flag a pick that
 * duplicates another source, keep Expertise to proficient skills (once each), and offer a
 * replacement for what you'd have twice (PHB: choose a different proficiency of the same kind).
 */
function finalizeProficiencies(ctx: Ctx) {
  offerReplacements(ctx);
  fillShortLists(ctx);
  const { earlier, others, had } = profClash(ctx);
  for (const spec of [...ctx.specs]) {
    if (!spec.profCat || spec.profCat === 'expertise') continue;
    const mine = new Set(ctx.char.choices[spec.id] ?? []);
    const twice: [Option, string][] = [];
    for (const o of spec.options) {
      const [cat, val] = splitProf(spec.profCat, o.value);
      const elsewhere = others(spec, o.value);
      const before = had(spec, o.value);
      if ((spec.upgrade || spec.doubles) && cat === 'skill' && before) {
        // Its own Expertise is recorded under the choice's id without the number at the end.
        const exp = ctx.profSrc.find((r) => r.cat === 'expertise' && r.value === val && r.owner !== spec.id && !(spec.doubles && spec.id.startsWith(r.owner.replace(/^fixed:/, ''))));
        if (exp && !mine.has(o.value)) {
          o.disabled = true;
          o.detail = `already has Expertise (${exp.label})`;
        } else {
          o.detail = spec.upgrade ? 'gives Expertise' : `already proficient · ${before.label}`;
          if (spec.upgrade && mine.has(o.value)) {
            ctx.g.expertise.add(val);
            ctx.profSrc.push({ cat: 'expertise', value: val, owner: spec.id, label: spec.upgrade, step: spec.step });
            ctx.g.applied.push({ from: spec.upgrade, text: `Expertise: ${o.label}` });
          }
        }
        continue;
      }
      if (!elsewhere.length) continue;
      if (!mine.has(o.value)) {
        o.disabled = true;
        o.detail = `already proficient · ${elsewhere[0].label}`;
      } else if (before) twice.push([o, before.label]);
      else {
        // What a later level gives you too doesn't undo the pick.
        const later = elsewhere.find((r) => r.owner.startsWith('fixed:'));
        if (later) o.detail = `also from ${later.label}`;
      }
    }
    // With nothing else to pick, there's nothing to correct.
    if (spec.options.some((o) => !o.disabled && !mine.has(o.value)))
      for (const [o, from] of twice) {
        o.problem = `${o.label} is already granted by ${from}, choose a different one`;
        ctx.warnings.push({ step: spec.step, text: `${spec.section}: ${o.problem}`, spec: spec.id });
      }
    // The to-do was counted before the options you already have were greyed out.
    if (spec.options.filter((o) => mine.has(o.value)).length >= picksNeeded(spec)) ctx.warnings = ctx.warnings.filter((w) => w.spec !== spec.id || w.text !== `${spec.section}: ${spec.label}`);
  }
  // Last, once every skill is known: Expertise needs proficiency, and applies once per skill.
  for (const spec of ctx.specs) {
    if (spec.profCat !== 'expertise') continue;
    const mine = new Set(ctx.char.choices[spec.id] ?? []);
    for (const o of spec.options) {
      const val = o.value.toLowerCase();
      const others = ctx.profSrc.filter((r) => r.cat === 'expertise' && r.value === val && r.owner !== spec.id);
      const unskilled = SKILL_NAMES.includes(val) && !ctx.g.skills.has(val);
      o.detail = unskilled ? 'not proficient' : others.length ? `already has Expertise (${others[0].label})` : undefined;
      if (!mine.has(o.value)) {
        o.disabled = !!o.detail;
        o.hidden = unskilled;
        continue;
      }
      const first = others.find((r) => earlier(r.owner, spec.id));
      if (unskilled) {
        o.problem = `${o.label} can't have Expertise: not proficient`;
        ctx.g.expertise.delete(val);
        dropApplied(ctx.g, 'Expertise', o.label);
      } else if (first) o.problem = `${o.label} already has Expertise from ${first.label}`;
      if (o.problem) ctx.warnings.push({ step: spec.step, text: `${spec.section}: ${o.problem}`, spec: spec.id });
    }
  }
}

/** Takes one name out of the "Applied automatically" lines ("Expertise: Arcana, Religion"). */
function dropApplied(g: Grants, label: string, name: string) {
  g.applied = g.applied.flatMap((x) => {
    if (!x.text.startsWith(`${label}: `)) return [x];
    const left = x.text.slice(label.length + 2).split(', ').filter((n) => n.toLowerCase() !== name.toLowerCase());
    return left.length ? [{ ...x, text: `${label}: ${left.join(', ')}` }] : [];
  });
}

/** Class starting proficiency strings ("light", "{@item shield|phb|shields}", "simple"). */
function addStringProfs(g: Grants, cat: 'armor' | 'weapon' | 'tool', list: any[] | undefined) {
  for (const x of list ?? []) {
    const s = typeof x === 'string' ? x : x?.proficiency ?? x?.full ?? '';
    if (!s) continue;
    const item = /\{@item ([^|}]+)/.exec(s);
    if (cat === 'armor') g.armor.add(normProf('armor', item ? item[1] : s));
    else if (cat === 'weapon') g.weapons.add(item ? item[1].toLowerCase() : stripTags(s).toLowerCase());
    else g.tools.add(stripTags(s).toLowerCase());
  }
}

/* ----------------------------------------------------- 5etools Foundry data */

/** Damage/condition lists in entryData: strings, or {choose: {from}}. */
function damageList(ctx: Ctx, id: string, step: StepId, section: string, list: any[] | undefined, set: Set<string>, label: string) {
  if (!Array.isArray(list)) return;
  list.forEach((x, i) => {
    if (typeof x === 'string') set.add(x.toLowerCase());
    else if (x?.choose?.from) {
      const vals = addSpec(ctx, { id: `${id}:${i}`, step, section, label: (x.choose.count ?? 1) > 1 ? `Choose ${x.choose.count} ${label.replace(/y$/, 'ie')}s` : `Choose a ${label}`, count: x.choose.count ?? 1, kind: 'generic', options: stringOptions(x.choose.from) });
      vals.forEach((v) => set.add(v.toLowerCase()));
    }
  });
}

/**
 * Applies the structured data 5etools keeps for its Foundry VTT export: entryData (proficiencies,
 * expertise, resistances, senses, spells) and passive active effects (speed, AC, HP, senses…).
 */
function applyFoundry(ctx: Ctx, fe: Any | undefined, id: string, step: StepId, section: string, gateLevel: number, from: string, entries?: any, inherit?: Ability[]) {
  if (!fe || fe.isIgnored) return;
  const cls = classOf(id);
  const hasFeature = (name?: string) => !name || ctx.g.features.some((f) => f.name === name);
  const ed: Any | undefined = hasFeature(fe._entryNeeds) ? fe.entryData : undefined;
  if (ed) {
    const g = ctx.g;
    const before = {
      Armor: new Set(g.armor),
      Weapons: new Set(g.weapons),
      Tools: new Set(g.tools),
      Skills: new Set(g.skills),
      Languages: new Set(g.languages),
      'Saving throws': new Set<string>(g.saves),
      Expertise: new Set(g.expertise),
      Resistance: new Set(g.resist),
      Immunity: new Set(g.immune),
      'Condition immunity': new Set(g.conditionImmune),
    };
    const after: Record<string, Set<string>> = {
      Armor: g.armor,
      Weapons: g.weapons,
      Tools: g.tools,
      Skills: g.skills,
      Languages: g.languages,
      'Saving throws': g.saves,
      Expertise: g.expertise,
      Resistance: g.resist,
      Immunity: g.immune,
      'Condition immunity': g.conditionImmune,
    };
    const skills = profChoices(ctx, `${id}:fd:skills`, step, section, ed.skillProficiencies, 'skill');
    if (ed.insteadFrom?.skill) ctx.insteadFrom.set(`fixed:${id}:fd:skills`, ed.insteadFrom.skill);
    if (ed.insteadFrom?.language) ctx.insteadFrom.set(`fixed:${id}:fd:langs`, ed.insteadFrom.language.flatMap((l: string) => universe(ctx, 'language', l)));
    if (ed.insteadFrom?.tool) ctx.insteadFrom.set(`fixed:${id}:fd:tools`, ed.insteadFrom.tool.flatMap((t: string) => (t.startsWith('any') ? universe(ctx, 'tool', t) : [t])));
    if (ed.abilityToPickedSkills) {
      const ab = ed.abilityToPickedSkills as Ability;
      for (const s of skills) {
        g.skillBonus.push({ skill: s, ability: ab });
        g.applied.push({ from, text: `${titleCase(s)}: add your ${ab.toUpperCase()} modifier (minimum +1)` });
      }
    }
    if (ed.expertiseInPickedSkills) {
      skills.forEach((s) => g.expertise.add(s));
      recordProfs(ctx, 'expertise', skills, `fixed:${id}:fd:skills`, section, step);
      for (const spec of ctx.specs) if (spec.id.startsWith(`${id}:fd:skills:`)) spec.doubles = true;
    }
    profChoices(ctx, `${id}:fd:tools`, step, section, ed.toolProficiencies, 'tool');
    profChoices(ctx, `${id}:fd:langs`, step, section, ed.languageProficiencies, 'language');
    profChoices(ctx, `${id}:fd:weapons`, step, section, ed.weaponProficiencies, 'weapon');
    profChoices(ctx, `${id}:fd:armor`, step, section, ed.armorProficiencies, 'armor');
    saveProfs(ctx, `${id}:fd:saves`, step, section, ed.savingThrowProficiencies, from);
    profChoices(ctx, `${id}:fd:expertise`, step, section, ed.expertise, 'expertise');
    damageList(ctx, `${id}:fd:resist`, step, section, ed.resist, ctx.g.resist, 'damage resistance');
    damageList(ctx, `${id}:fd:immune`, step, section, ed.immune, ctx.g.immune, 'damage immunity');
    damageList(ctx, `${id}:fd:ci`, step, section, ed.conditionImmune, ctx.g.conditionImmune, 'condition immunity');
    for (const s of ed.senses ?? []) for (const [k, v] of Object.entries(s as Any)) if (typeof v === 'number') ctx.g.senses[k] = Math.max(ctx.g.senses[k] ?? 0, v);
    additionalSpells(ctx, `${id}:fd:spells`, step, section, ed.additionalSpells, gateLevel, from, undefined, inherit);
    ((ed.weaponKinds ?? []) as WeaponPick[]).forEach((w, i) => {
      if (w.level && w.level > gateLevel) return;
      // A pick at a later level stands beside that level's features.
      const at = w.level ? id.replace(/:L\d+:/, `:L${w.level}:`) : id;
      weaponKindChoice(ctx, `${at}:weapon${i}`, step, w.level ? section.replace(/ \d+: /, ` ${w.level}: `) : section, w, from);
    });
    for (const [label, prev] of Object.entries(before)) {
      const added = [...after[label]].filter((x) => !prev.has(x));
      if (added.length) g.applied.push({ from, text: `${label}: ${added.map((x) => (label === 'Saving throws' ? x.toUpperCase() : titleCase(x))).join(', ')}` });
    }
  }
  // Dual Wielder's AC bonus is conditional (two weapons); Defense is handled by the override table.
  const skipAcBonus = /^dual wielder$/i.test(fe.name ?? '');
  for (const eff of fe.effects ?? []) if (isPassive(eff)) applyChanges(ctx.g, eff.changes, ctx.env, from, { skipAcBonus, cls });
  // Override-defined choices (e.g. Aspect of the Wilds: Owl / Panther / Salmon)
  const chooses: Pick[] = [fe._choose ?? []].flat();
  const named = chooses.length ? namedTexts(entries, ctx.view) : new Map<string, any>();
  const own: string[] = [];
  chooses.forEach((ch, i) => {
    if ((ch.level ?? 0) > gateLevel || !hasFeature(ch.needs)) return;
    const texts = ch.noText ? new Map<string, any>() : named;
    if (ch.group && !ctx.taken.has(ch.group)) ctx.taken.set(ch.group, []);
    const taken = ch.group ? ctx.taken.get(ch.group)! : own;
    // Options that are paragraphs of the feature come with their text; a species or feat offers only the ones it describes.
    const all = Object.keys(ch.options);
    const told = all.filter((o) => texts.has(o.toLowerCase()));
    const specId = `${id}:fd:choose${i || ''}`;
    const mine = ctx.char.choices[specId] ?? [];
    const options = (told.length ? told : all).map((o): Option => {
      const twice = taken.includes(o) && o !== ch.again;
      return {
        value: o,
        label: o,
        detail: ch.options[o].detail,
        entity: texts.has(o.toLowerCase()) ? { name: o, entries: texts.get(o.toLowerCase()) } : undefined,
        ...(twice && !mine.includes(o) ? { disabled: true, detail: 'already chosen' } : {}),
        ...(twice && mine.includes(o) ? { problem: `You already have ${o}: choose a different one` } : {}),
      };
    });
    const picked = addSpec(ctx, { id: specId, step, section, label: ch.label, count: 1, kind: 'generic', options });
    for (const o of options) if (o.problem) ctx.warnings.push({ step, text: `${section}: ${o.problem}`, spec: specId });
    for (const p of picked) {
      taken.push(p);
      // A class feature's pick goes on the sheet under the feature's name, unless there's more to pick to say what it is.
      const at = cls && /^cls:[^>]+?:L(\d+):/.exec(id)?.[1];
      if (at && !ch.options[p].choose) ctx.g.features.push({ name: `${ch.as ?? fe.name}: ${p}`, source: from.split(': ')[0], entries: texts.get(p.toLowerCase()), level: Number(at), pick: true });
      applyFoundry(ctx, withOverride(undefined, ch.options[p], p), `${specId}:${p}`, step, section, gateLevel, `${from}: ${p}`);
    }
  });
  // "…and again at 10th level": stands beside that level's features.
  for (const x of (fe._later ?? []) as NonNullable<Override['later']>) {
    if (x.level > gateLevel) continue;
    const before = ctx.specs.length;
    applyFoundry(ctx, { name: fe.name, entryData: x.entryData }, id.replace(/:L\d+:/, `:L${x.level}:`), step, section.replace(/ \d+: /, ` ${x.level}: `), gateLevel, from);
    for (const spec of ctx.specs.slice(before)) spec.label = `${fe.name}: ${spec.label[0].toLowerCase()}${spec.label.slice(1)}`;
  }
  // What follows from the choice made for the subclass's spells (the land, the genie's kind)
  if (fe._bySpellOption && cls) {
    const ref = ctx.char.classes.find((c) => c.ref === cls);
    const sub = (ctx.view.findClass(cls)?.subclasses ?? []).find((x: Any) => `${x.name}|${x.source}` === ref?.subclass);
    const name = sub?.additionalSpells?.[Number(ctx.char.choices[`sub:${cls}:spells:alt`]?.[0] ?? NaN)]?.name;
    const ov = name && (fe._bySpellOption as Record<string, Override>)[name];
    if (ov) applyFoundry(ctx, withOverride(undefined, ov, name), `${id}:${name}`, step, section, gateLevel, `${from}: ${name}`);
  }
}

/** The class a choice's id belongs to, if what it grants counts as that class's: its features and options, not a feat taken at one of its levels. */
function classOf(id: string): string | undefined {
  return /^(?:cls|sub|spells):([^:>]+):(?:of:[^>]+>)?[^>]*$/.exec(id)?.[1];
}

/** The named paragraphs inside a feature's text, by lower-case name. */
function namedTexts(entries: any, view: DataView): Map<string, any> {
  const out = new Map<string, any>();
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    // "Guardian" as a feature of its own, shown in this one's text
    const ref = refEntity(n, view);
    if (ref?.entries) return void out.set(String(ref.name).toLowerCase(), ref.entries);
    const text = n.entries ?? (n.entry ? [n.entry] : undefined);
    if (typeof n.name === 'string' && text) out.set(stripTags(n.name).replace(/[.:]$/, '').toLowerCase(), text);
    walk(n.entries);
    walk(n.items);
  };
  walk(entries);
  return out;
}

/* ------------------------------------------------------- kinds of weapons */

/** One of each kind of weapon in your books, the edition's own first. */
function weaponKinds(ctx: Ctx, fits: (w: Any) => boolean): Any[] {
  const own = ctx.char.settings.edition === '2024' ? 'XPHB' : 'PHB';
  const byName = new Map<string, Any>();
  for (const w of ctx.view.items) {
    // Firearms and weapons of other ages need their own proficiency.
    if (!w.weaponCategory || w.firearm || w.age || !fits(w)) continue;
    const k = w.name.toLowerCase();
    if (!byName.has(k) || w.source === own) byName.set(k, w);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const isMelee = (w: Any) => String(w.type ?? '').split('|')[0] === 'M';

/** "Choose one type of weapon" to be proficient with. Runs once all other proficiencies are known, so those can be greyed out. */
function weaponKindChoice(ctx: Ctx, id: string, step: StepId, section: string, w: WeaponPick, from: string) {
  ctx.late.push(() => {
    const fits = (x: Any) =>
      /^(simple|martial)$/.test(x.weaponCategory) &&
      (!w.kind || isMelee(x) === (w.kind === 'melee')) &&
      (w.also?.includes(x.name.toLowerCase()) || !weaponProps(x).some((p) => w.without?.includes(p)));
    const mine = ctx.char.choices[id] ?? [];
    const options = weaponKinds(ctx, fits).map((x): Option => {
      const value = refOf(x);
      const name = x.name.toLowerCase();
      const have = w.monk ? ctx.g.monkWeapons.has(name) : isWeaponProficient(ctx.g.weapons, x);
      return { value, label: x.name, detail: titleCase(x.weaponCategory), entity: x, ...(have && !mine.includes(value) ? { disabled: true, detail: w.monk ? 'already chosen' : 'already proficient' } : {}) };
    });
    const names = addSpec(ctx, { id, step, section, label: w.label, count: w.count, kind: 'item', options }).map((v) => labelOfValue(v));
    for (const n of names) {
      ctx.g.weapons.add(n.toLowerCase());
      if (w.monk) ctx.g.monkWeapons.add(n.toLowerCase());
    }
    if (names.length) ctx.g.applied.push({ from, text: `Weapons: ${names.join(', ')}` });
  });
}

/** Weapons whose mastery property you could use: ones you're proficient with. */
function masterableWeapons(ctx: Ctx, meleeOnly = false): Any[] {
  // Weapons a feature makes (Soulknife's Psychic Blade) come with their mastery for free; they're not a pick.
  const mastery = (w: Any) => Array.isArray(w.mastery) && w.mastery.length > 0 && w.mastery.every((m: Any) => typeof m === 'string');
  return weaponKinds(ctx, (w) => mastery(w) && (!meleeOnly || isMelee(w)) && isWeaponProficient(ctx.g.weapons, w));
}

const masteryOf = (w: Any): string => parseRef(String(typeof w.mastery[0] === 'string' ? w.mastery[0] : w.mastery[0]?.uid)).name;

/** The weapons themselves: the UI shows a weapon's stats plus its mastery property's text. */
const masteryOptions = (ctx: Ctx, meleeOnly = false): Option[] => masterableWeapons(ctx, meleeOnly).map((w) => ({ value: refOf(w), label: w.name, detail: masteryOf(w), entity: w }));

/** A choice of weapons to use the mastery property of. `from`: the class or feat that gives it. */
function addMasteries(ctx: Ctx, spec: ChoiceSpec, from: string) {
  const refs = addSpec(ctx, spec);
  ctx.masterySpecs.push({ spec, from });
  for (const v of refs) {
    const w = ctx.view.findItem(v);
    if (w && !ctx.g.weaponMasteries.some((x) => x.weapon === v)) ctx.g.weaponMasteries.push({ weapon: v, weaponName: w.name, mastery: masteryOf(w) });
  }
}

/** A second class (or a feat) gains nothing from a weapon whose mastery you can use already: grey it out, and flag a pick made twice. */
function finalizeMasteries(ctx: Ctx) {
  const picked = ctx.masterySpecs.map(({ spec, from }) => ({ spec, from, names: new Set(spec.options.filter((o) => ctx.char.choices[spec.id]?.includes(o.value)).map((o) => o.label)) }));
  picked.forEach(({ spec, names }, i) => {
    for (const o of spec.options) {
      const at = picked.findIndex((x, j) => j !== i && x.names.has(o.label));
      if (at < 0) continue;
      if (!names.has(o.label)) {
        o.disabled = true;
        o.detail = `already chosen · ${picked[at].from}`;
      } else if (at < i) {
        o.problem = `${o.label} is already chosen for ${picked[at].from}, choose a different weapon`;
        ctx.warnings.push({ step: spec.step, text: `${spec.section}: ${o.problem}`, spec: spec.id });
      }
    }
  });
}

/* ------------------------------------------- the species a feat asks for */

/** Is `word` in the text as a word of its own? "elf" is in "Sea Elf", not in "Half-Elf" or "Selfless". */
const hasWord = (text: string, word: string) => new RegExp(`(?:^|[^\\w-])${escapeRegExp(word)}(?![\\w-])`, 'i').test(text);

/** What a species counts as: its name, "also considered an elf" (Sea Elf), "alias: Half-Elf" (Khoravar). */
const speciesNames = (s: Any): string => [String(s._versionOf ?? s.name).split(';')[0], s.raceName, ...(s.alias ?? []), ...(s.creatureTypeTags ?? []).map((t: any) => t?.tag ?? t)].filter(Boolean).join('\n');
/** Its lineage: "Elf; Drow Lineage", "High". A half-elf's "Drow Descent" doesn't make it a drow. */
const lineageNames = (list: unknown[]): string => list.filter((x) => x && !/\bdescent\b/i.test(String(x))).join('\n');

const allSpeciesNames = new WeakMap<Any[], string>();
/** Every species and lineage in the data, to tell a species you aren't from words like "GM permission". */
function knownSpecies(ctx: Ctx): string {
  const races = ctx.view.data.races;
  let all = allSpeciesNames.get(races);
  if (all === undefined) allSpeciesNames.set(races, (all = races.map((r) => `${speciesNames(r)}\n${lineageNames([...(r.subraces ?? []), ...(r.versions ?? [])].map((x: Any) => x.name))}`).join('\n')));
  return all;
}

/** Are you the species (or size) a feat asks for? undefined: that isn't known yet, or not from the data. */
function fitsSpecies(ctx: Ctx, need: Any): boolean | undefined {
  const sp = ctx.species;
  if (!sp) return undefined;
  let name = String(need.name).trim();
  const size = /^(tiny|small|medium|large)(?: race)?$/i.exec(name)?.[1];
  if (size) {
    const mine = growsBySize(sp, ctx.totalLevel) ?? (sp.size?.length > 1 ? ctx.char.choices['species:size']?.[0] : sp.size?.[0]);
    return mine && mine === size[0].toUpperCase();
  }
  // "Human (No Conflicting Marks)"
  if (!hasWord(knownSpecies(ctx), name)) name = name.replace(/\s*\([^()]*\)$/, '');
  if (!hasWord(knownSpecies(ctx), name)) return undefined;
  const lineage = lineageNames([sp.name, sp._subraceName]);
  const toPick = ctx.openSpecies ? lineageNames([...(sp.subraces ?? []), ...(sp.versions ?? [])].map((x: Any) => x.name)) : '';
  if (!hasWord(speciesNames(sp), name) && !hasWord(lineage, name)) return hasWord(toPick, name) ? undefined : false;
  if (!need.subrace || hasWord(lineage, String(need.subrace))) return true;
  return ctx.openSpecies ? undefined : false;
}

/** "Elf or Half-Elf", "Elf (Drow)", "Dwarf or a Small race" */
const speciesNeeded = (list: Any[]): string => list.map((r) => (r.displayEntry ? stripTags(r.displayEntry) : `${titleCase(String(r.name))}${r.subrace ? ` (${titleCase(String(r.subrace))})` : ''}`)).join(' or ');

/** Is this feat for a species you aren't, whatever else you do? */
const otherSpeciesOnly = (ctx: Ctx, feat: Any): boolean => !!feat.prerequisite?.length && (feat.prerequisite as Any[]).every((p) => p.race?.length && p.race.every((r: Any) => fitsSpecies(ctx, r) === false));

/* -------------------------------------------------------------------- feats */

function featPrereqProblem(ctx: Ctx, feat: Any): string | null {
  const pre: any[] | undefined = feat.prerequisite;
  if (!Array.isArray(pre) || !pre.length) return null;
  const problems = pre.map((p) => {
    const lvl = typeof p.level === 'number' ? p.level : p.level?.level;
    if (lvl && ctx.totalLevel < lvl) return `level ${lvl}`;
    const cls = p.level?.class?.name;
    if (cls && !ctx.char.classes.some((c) => ctx.view.findClass(c.ref)?.name === cls && classLevel(ctx.char, c.ref) >= (lvl ?? 1))) return `${cls} level ${lvl ?? 1}`;
    if (Array.isArray(p.ability) && ctx.scores) {
      const ok = p.ability.some((o: Any) => Object.entries(o).every(([a, n]) => (ctx.scores![a as Ability] ?? 0) >= (n as number)));
      if (!ok) return p.ability.map((o: Any) => Object.entries(o).map(([a, n]) => `${a.toUpperCase()} ${n}`).join(' & ')).join(' or ');
    }
    // "The ability to cast at least one spell" (2014) can come from anywhere; the rest ask for the class feature.
    if (p.spellcasting && !ctx.hasCasting && !ctx.g.alwaysSpells.length) return 'spellcasting';
    if ((p.spellcasting2020 || p.spellcastingFeature || p.spellcastingPrepared) && !ctx.hasCasting) return 'spellcasting';
    if (Array.isArray(p.feature) && !p.feature.some((f: string) => (f === 'Fighting Style' ? ctx.hasStyle : /^(spellcasting|pact magic)$/i.test(f) ? ctx.hasCasting : ctx.g.features.some((x) => x.name === f)))) return p.feature.join(' or ');
    const mine = ctx.g.feats.map((x) => ctx.view.findFeat(x.ref)).filter(Boolean) as Any[];
    if (Array.isArray(p.feat)) {
      const need = p.feat.map((r: string) => parseRef(r));
      if (!need.some((r: Any) => mine.some((f) => lcKey(f.name, f.source) === lcKey(r.name, r.source)))) return need.map((r: Any) => ctx.view.findFeat(`${r.name}|${r.source}`)?.name ?? titleCase(r.name)).join(' or ');
    }
    if (Array.isArray(p.featCategory) && !mine.some((f) => p.featCategory.includes(f.category))) return `a ${featCategoryNames(p.featCategory)} feat`;
    if (Array.isArray(p.exclusiveFeatCategory) && mine.some((f) => p.exclusiveFeatCategory.includes(f.category))) return `no other ${featCategoryNames(p.exclusiveFeatCategory)} feat`;
    if (Array.isArray(p.background)) {
      const bg = ctx.view.findBackground(ctx.char.background)?.name;
      if (!p.background.some((b: Any) => b.name === bg)) return `the ${p.background.map((b: Any) => b.name).join(' or ')} background`;
    }
    if (Array.isArray(p.proficiency)) {
      for (const pr of p.proficiency) {
        if (pr.armor && !ctx.g.armor.has(normProf('armor', pr.armor))) return `${pr.armor} armor proficiency`;
        const kind = pr.weapon ?? pr.weaponGroup;
        if (kind && !ctx.g.weapons.has(String(kind).toLowerCase())) return `${kind} weapon proficiency`;
      }
    }
    if (Array.isArray(p.race) && !p.race.some((r: Any) => fitsSpecies(ctx, r))) return speciesNeeded(p.race);
    return null;
  });
  if (problems.some((x) => x === null)) return null;
  // Any one of them will do.
  return uniq(problems as string[]).join(' or ');
}

function featOption(ctx: Ctx, f: Any): Option {
  const problem = featPrereqProblem(ctx, f);
  return { value: refOf(f), label: f.name, detail: problem ? `Requires ${problem}` : f.source, entity: f, ...(otherSpeciesOnly(ctx, f) ? { hidden: true } : {}) };
}

function featOptions(ctx: Ctx, categories: string[] | null): Option[] {
  return ctx.view.feats.filter((f) => !categories || categories.includes(f.category)).map((f) => featOption(ctx, f));
}

/** A feat for another species isn't offered; one you had already picked stays in sight, with what's wrong. */
function finalizeFeats(ctx: Ctx) {
  for (const spec of ctx.specs) {
    if (spec.kind !== 'feat') continue;
    for (const o of spec.options) {
      if (!o.hidden || !ctx.char.choices[spec.id]?.includes(o.value)) continue;
      o.hidden = false;
      o.problem = `${o.label} requires ${uniq((o.entity!.prerequisite as Any[]).map((p) => speciesNeeded(p.race))).join(' or ')}, choose a different feat`;
      ctx.warnings.push({ step: spec.step, text: `${spec.section}: ${o.problem}`, spec: spec.id });
    }
  }
}

/**
 * "…or another feat of your choice for which you qualify": every feat, apart from Fighting Styles for those without that feature
 * ("FS:P" only ever comes with it) and Epic Boons before level 19. `first`: the feats the feature is about.
 */
function anyFeatOptions(ctx: Ctx, first: (feat: Any) => boolean): Option[] {
  const all = featOptions(ctx, null).filter(({ entity: f }) => {
    const cat = String(f?.category ?? '');
    return cat === 'FS' ? ctx.hasStyle : cat === 'EB' ? ctx.totalLevel >= 19 : !cat.startsWith('FS:');
  });
  return [...all.filter((o) => first(o.entity!)), ...all.filter((o) => !first(o.entity!))];
}

function featChoices(ctx: Ctx, id: string, step: StepId, section: string, blocks: any[] | undefined) {
  if (!Array.isArray(blocks) || !blocks.length) return;
  let block = blocks[0];
  if (blocks.length > 1) {
    const alt = addSpec(ctx, {
      id: `${id}:alt`,
      step,
      section,
      label: 'Choose a feat option',
      count: 1,
      kind: 'alt',
      options: blocks.map((b, i) => ({
        value: String(i),
        label: Object.keys(b)
          .map((k) => (k.startsWith('any') ? 'feat of your choice' : titleCase(k.split('|')[0])))
          .join(' + '),
      })),
    });
    if (!alt.length) return;
    block = blocks[Number(alt[0])];
  }
  let n = 0;
  for (const [k, v] of Object.entries(block as Any)) {
    if (k === 'anyFromCategory' || k === 'any') {
      const cats = k === 'any' ? null : ((v as Any).category as string[]);
      const count = k === 'any' ? (typeof v === 'number' ? v : 1) : (v as Any).count ?? 1;
      const specId = `${id}:feat:${n++}`;
      const vals = addSpec(ctx, {
        id: specId,
        step,
        section,
        label: `Choose ${count === 1 ? 'a feat' : `${count} feats`}${cats ? ` (${featCategoryNames(cats)})` : ''}`,
        count,
        kind: 'feat',
        options: featOptions(ctx, cats),
      });
      vals.forEach((ref) => addFeat(ctx, ref, specId, step, section));
    } else if (v) {
      const f = ctx.view.findFeat(k);
      if (f) {
        ctx.fixedFeats.push(f);
        addFeat(ctx, refOf(f), `${id}:fixed`, step, section);
      }
      if (!f) ctx.g.notes.push(`Feat: ${titleCase(k.split('|')[0])}`);
    }
  }
}

/** "Fighting Style" for ['FS', 'FS:P']: the part after the colon only says which class's extra feats are included. */
function featCategoryNames(cats: string[]): string {
  const names: Record<string, string> = { O: 'Origin', G: 'General', FS: 'Fighting Style', EB: 'Epic Boon', D: 'Dragonmark', DG: 'Dragonmark' };
  return uniq(cats.map((c) => names[c.split(':')[0]] ?? c)).join(', ');
}

/** An option's value, once more for each time you can take it again: "Agonizing Blast|XPHB", "Agonizing Blast|XPHB#2"… The next one is offered once you have one. */
function copies(ref: string, max: number, picked: string[]): string[] {
  const all = Array.from({ length: Math.max(1, max) }, (_, i) => (i ? `${ref}#${i + 1}` : ref));
  const last = all.findLastIndex((v) => picked.includes(v));
  return all.slice(0, last + 2);
}

/** What some invocations ask for: one of your Warlock cantrips (Agonizing Blast) or an Origin feat (Lessons of the First Ones). */
function invocationChoices(ctx: Ctx, id: string, step: StepId, section: string, o: Any, feature: Grants['features'][number]) {
  for (const fp of o.featProgression ?? []) {
    const specId = `${id}:fp:${fp.name}`;
    const count = progressionAt(fp.progression, Math.max(1, ctx.totalLevel));
    const vals = addSpec(ctx, { id: specId, step, section, label: `Choose ${count === 1 ? 'a feat' : `${count} feats`} (${featCategoryNames(fp.category ?? [])})`, count, kind: 'feat', options: featOptions(ctx, fp.category ?? null) });
    vals.forEach((r) => addFeat(ctx, r, specId, step, section));
    if (isRepeatable(o)) ctx.listFeats.push({ feat: o.name, alt: specId });
  }
  const text = String(o.entries?.[0] ?? '');
  const filter = /^Choose one of your known \{@filter [^|{}]+\|spells\|([^{}]+)\}/i.exec(text)?.[1];
  if (!filter) return;
  const specId = `${id}:cantrip`;
  ctx.listFeats.push({ feat: o.name, alt: specId });
  // Once every cantrip you know is known.
  ctx.late.push(() => {
    const ranged = /range of 10\+ feet/i.test(text);
    const fits = (f: string) => spellFilterOptions(ctx, f).filter((x) => !ranged || (x.entity?.range?.distance?.type === 'feet' && x.entity.range.distance.amount >= 10));
    const onList = new Set(fits(filter).map((x) => x.value));
    // Pact of the Tome's cantrips "function as Warlock spells for you", whatever list they're from.
    const anyList = fits(filter.replace(/\|class=[^|]*/i, ''));
    const asWarlock = new Set(ctx.g.features.filter((x) => /function as warlock spells for you|considered a warlock cantrip for you/i.test(JSON.stringify(x.entries ?? []))).map((x) => x.name));
    const picked = new Set(ctx.specs.filter((x) => /^spells:Warlock\|.*:cantrips$/.test(x.id)).flatMap((x) => ctx.char.choices[x.id] ?? []));
    const known = (ref: string) => (onList.has(ref) && picked.has(ref)) || ctx.g.alwaysSpells.some((a) => a.ref === ref && (onList.has(ref) || asWarlock.has(a.from)));
    const options = anyList.filter((x) => known(x.value));
    if (!options.length) ctx.warnings.push({ step: 'spells', text: `${section}: needs a Warlock cantrip it can apply to, choose one first` });
    const [cantrip] = addSpec(ctx, { id: specId, step, section, label: 'Choose one of your Warlock cantrips', count: 1, kind: 'generic', options });
    if (cantrip) feature.name = `${o.name} (${labelOfValue(cantrip)})`;
  });
}

/** 2024: the feat that has taken an older option's place (the Fighting Styles), if it's in your books. */
function featInstead(ctx: Ctx, o: Any): Any | undefined {
  if (ctx.char.settings.edition !== '2024' || ctx.view.allowed(o)) return undefined;
  return (o.reprintedAs ?? [])
    .filter((r: any) => r?.tag === 'feat')
    .map((r: any) => ctx.view.findFeat(r.uid))
    .find((f: Any | undefined) => f && ctx.view.allowed(f));
}

/** What an invocation (or another option) asks for that you don't have yet: "Pact of the Blade", "Eldritch Blast". */
function optionPrereqProblem(ctx: Ctx, o: Any): string | null {
  const have = ctx.g.optionalFeatures.map((x) => x.ref.split('#')[0].toLowerCase());
  const known = new Set([...ctx.specs.filter((s) => s.step === 'spells' && s.kind === 'spell').flatMap((s) => ctx.char.choices[s.id] ?? []), ...ctx.g.alwaysSpells.map((a) => a.ref)].map((r) => r.toLowerCase()));
  // A spell counts whichever book it's from.
  const knows = (name: string) => [...known].some((r) => r.startsWith(`${name.toLowerCase()}|`));
  const problems = ((o.prerequisite ?? []) as Any[]).map((p) => {
    const need: string[] = [];
    if (p.pact && !have.some((r) => r.startsWith(`pact of the ${String(p.pact).toLowerCase()}|`))) need.push(`Pact of the ${p.pact}`);
    for (const r of (p.optionalfeature ?? []) as string[]) if (!have.includes(r.toLowerCase())) need.push(ctx.view.findOptionalFeature(r)?.name ?? titleCase(parseRef(r).name));
    for (const s of (p.spell ?? []) as (string | Any)[]) {
      if (typeof s !== 'string') {
        // "a Warlock Cantrip That Deals Damage"
        const fits = spellFilterOptions(ctx, String(s.choose ?? '')).filter((x) => x.entity?.damageInflict?.length);
        if (!fits.some((x) => known.has(x.value.toLowerCase()))) need.push(`a Warlock cantrip that deals damage${String(s.choose).includes('spell attack') ? ' with an attack roll' : ''}`);
      } else if (/#x$/.test(s)) {
        // "hex spell or a warlock feature that curses", such as Hexblade's Curse or Sign of Ill Omen
        if (!knows('hex') && !ctx.g.features.some((f) => /^(Hexblade's Curse|Sign of Ill Omen)$/.test(f.name))) need.push('Hex or a warlock feature that curses');
      } else if (!knows(parseRef(s).name)) need.push(titleCase(parseRef(s).name));
    }
    return need.join(' and ');
  });
  return problems.length && problems.every(Boolean) ? uniq(problems).join(' or ') : null;
}

/** Marks the options that ask for something you don't have, once everything you do have is known. */
function finalizeOptions(ctx: Ctx) {
  for (const spec of ctx.specs) {
    if (spec.kind !== 'optfeature') continue;
    for (const o of spec.options) {
      const problem = o.entity && optionPrereqProblem(ctx, o.entity);
      if (problem) o.detail = `Requires ${problem}`;
    }
  }
}

/** The skills and senses an option's regular data gives, as feats' do (Beguiling Influence, Blind Fighting), beside its Foundry data. */
function withOwnData(o: Any, fe: Any | undefined): Any | undefined {
  const { skillProficiencies, senses } = o;
  return skillProficiencies || senses ? { name: o.name, ...fe, entryData: { skillProficiencies, senses, ...fe?.entryData } } : fe;
}

/** Picks from a list of optional features: Fighting Styles, Maneuvers, Eldritch Invocations… */
function optFeatureChoices(ctx: Ctx, id: string, step: StepId, from: string, op: Any, count: number, level: number, allowed: (o: Any) => boolean) {
  const types: string[] = op.featureType ?? [];
  const vals = addSpec(ctx, {
    id,
    step,
    section: `${from}: ${op.name}`,
    label: `Choose ${count} ${count === 1 ? op.name.replace(/s$/, '') : op.name}`,
    count,
    kind: 'optfeature',
    options: [
      ...ctx.view.optionalFeatures
        .filter((o) => (o.featureType ?? []).some((t: string) => types.includes(t)) && allowed(o))
        .flatMap((o) => copies(refOf(o), isRepeatable(o) ? count : 1, ctx.char.choices[id] ?? []).map((value, i) => ({ value, label: `${o.name}${i ? ` (${i + 1})` : ''}`, detail: o.source, entity: o }))),
      ...uniq(ctx.view.data.optionalFeatures.filter((o) => (o.featureType ?? []).some((t: string) => types.includes(t))).map((o) => featInstead(ctx, o)))
        .filter((f): f is Any => !!f)
        .map((f) => ({ value: refOf(f), label: f.name, detail: f.source, entity: f })),
    ].sort((a, b) => a.label.localeCompare(b.label)),
  });
  for (const v of vals) {
    const o = ctx.view.findOptionalFeature(v);
    if (!o) {
      addFeat(ctx, v, id, step, `${from}: ${op.name}`);
      continue;
    }
    ctx.g.optionalFeatures.push({ ref: v, from });
    const feature: Grants['features'][number] = { name: o?.name ?? labelOfValue(v), source: `${from}: ${op.name}`, entries: o?.entries };
    ctx.g.features.push(feature);
    if (o) invocationChoices(ctx, `${id}>${v}`, step, `${from}: ${o.name}${v.includes('#') ? ` (${v.split('#')[1]})` : ''}`, o, feature);
    if (o)
      applyFoundry(
        ctx,
        withOwnData(o, withOverride(ctx.view.data.foundry.optionalFeature.get(lcKey(o.name, o.source)), OPTIONAL_FEATURE_OVERRIDES[lcKey(o.name, o.source)], o.name)),
        `${id}>${v}`,
        step,
        `${from}: ${o.name}`,
        level,
        o.name,
        o.entries,
      );
    additionalSpells(ctx, `${id}>${v}:spells`, 'spells', o?.name ?? '', o?.additionalSpells, level, o?.name ?? '');
    // Superior Technique: "You learn one maneuver of your choice."
    for (const more of o?.optionalfeatureProgression ?? []) optFeatureChoices(ctx, `${id}>${v}:of:${more.name}`, step, o!.name, more, progressionAt(more.progression, Math.max(1, ctx.totalLevel)), level, () => true);
  }
}

function addFeat(ctx: Ctx, ref: string, ctxId: string, step: StepId, parentSection: string) {
  const f = ctx.view.findFeat(ref);
  if (!f || ctx.depth > 4) return;
  ctx.depth++;
  ctx.g.feats.push({ ref: refOf(f), from: parentSection });
  const id = `${ctxId}>${refOf(f)}`;
  const text = JSON.stringify(f.entries ?? []);
  // "Elemental Adept (Fire)"
  const damageType = /must choose a different damage type/i.test(text) ? `${id}:fd:choose` : undefined;
  const type = damageType && ctx.char.choices[damageType]?.[0];
  if (damageType) ctx.listFeats.push({ feat: f.name, alt: damageType });
  ctx.g.features.push({ name: type ? `${f.name} (${type})` : f.name, source: 'Feat', entries: f.entries });
  const section = `${f.name} (feat)`;
  applyFoundry(ctx, withOverride(ctx.view.data.foundry.feat.get(lcKey(f.name, f.source)), FEAT_OVERRIDES[lcKey(f.name, f.source)], f.name), id, step, section, ctx.totalLevel, `${f.name} feat`, f.entries);
  // Structured defenses/senses that feats carry in the regular data
  damageList(ctx, `${id}:resist`, step, section, f.resist, ctx.g.resist, 'damage resistance');
  damageList(ctx, `${id}:immune`, step, section, f.immune, ctx.g.immune, 'damage immunity');
  damageList(ctx, `${id}:ci`, step, section, f.conditionImmune, ctx.g.conditionImmune, 'condition immunity');
  for (const sn of f.senses ?? []) for (const [k, v] of Object.entries(sn as Any)) if (typeof v === 'number') ctx.g.senses[k] = Math.max(ctx.g.senses[k] ?? 0, v);
  for (const sn of f.bonusSenses ?? []) for (const [k, v] of Object.entries(sn as Any)) if (k === 'darkvision' && typeof v === 'number') ctx.g.darkvisionExtend.push({ base: v, extra: v });
  const cap = f.category === 'EB' ? 30 : 20;
  const picked = abilityChoices(ctx, `${id}:ability`, step, section, f.ability, `${f.name} feat`, cap);
  const upgrades = /already have proficiency in it, you gain [^.]*Expertise/i.test(JSON.stringify(f.entries ?? []));
  profChoices(ctx, `${id}:skills`, step, section, f.skillProficiencies, 'skill', upgrades ? `${f.name} feat` : undefined);
  profChoices(ctx, `${id}:tools`, step, section, f.toolProficiencies, 'tool');
  profChoices(ctx, `${id}:langs`, step, section, f.languageProficiencies, 'language');
  // Weapon Master (2014): "four weapons of your choice. Each one must be a simple or a martial weapon."
  const anyWeapon = f.weaponProficiencies?.length === 1 && f.weaponProficiencies[0].choose?.fromFilter ? f.weaponProficiencies[0].choose : undefined;
  if (anyWeapon) weaponKindChoice(ctx, `${id}:weapons`, step, section, { label: `Choose ${anyWeapon.count ?? 1} weapons to be proficient with`, count: anyWeapon.count ?? 1 }, `${f.name} feat`);
  else profChoices(ctx, `${id}:weapons`, step, section, f.weaponProficiencies, 'weapon');
  // Weapon Master (2024): "the mastery property of one kind of Simple or Martial weapon of your choice"
  if (/use the mastery property of one kind/i.test(text))
    ctx.late.push(() => {
      const specId = `${id}:mastery`;
      addMasteries(ctx, { id: specId, step, section, label: 'Choose a kind of weapon to use its mastery property', count: 1, kind: 'item', options: masteryOptions(ctx) }, f.name);
    });
  profChoices(ctx, `${id}:armor`, step, section, f.armorProficiencies, 'armor');
  if (/^resilient/i.test(f.name)) {
    // One choice: the ability you increase is also the saving throw you gain.
    picked.forEach((a) => ctx.g.saves.add(a));
    recordProfs(ctx, 'save', picked, `${id}:ability:pick`, section, step);
    if (picked.length) ctx.g.applied.push({ from: `${f.name} feat`, text: `Saving throws: ${picked.map((a) => a.toUpperCase()).join(', ')}` });
  } else profChoices(ctx, `${id}:saves`, step, section, f.savingThrowProficiencies, 'save');
  skillToolChoices(ctx, `${id}:stl`, step, section, f.skillToolLanguageProficiencies);
  if (f.expertise?.length === 1 && Object.values(f.expertise[0]).every((v) => v === true)) {
    // "You also gain Expertise in that skill" (Aberrant Anatomy, Boon of Terror): nothing to choose.
    profChoices(ctx, `${id}:expertise`, step, section, f.expertise, 'expertise');
  } else if (Array.isArray(f.expertise)) {
    const count = Object.values(f.expertise[0] ?? {}).reduce((s: number, v) => s + (typeof v === 'number' ? v : 1), 0) || 1;
    const vals = addSpec(ctx, { id: `${id}:expertise`, step, section, label: `Choose ${count} skill${count > 1 ? 's' : ''} for Expertise`, count, kind: 'skill', options: skillOptions(), profCat: 'expertise' });
    vals.forEach((s) => ctx.g.expertise.add(s));
    recordProfs(ctx, 'expertise', vals, `${id}:expertise`, section, step);
  }
  // Martial Adept, Fighting Initiate, Metamagic Adept, Eldritch Adept
  for (const op of f.optionalfeatureProgression ?? []) {
    const count = progressionAt(op.progression, Math.max(1, ctx.totalLevel));
    const warlock = ctx.env.classLevels.warlock ?? 0;
    // Eldritch Adept: an invocation with a prerequisite is only for warlocks who meet it.
    optFeatureChoices(ctx, `${id}:of:${op.name}`, step, `${f.name} feat`, op, count, ctx.totalLevel, (o) => {
      if (!o.prerequisite?.length) return true;
      const lv = o.prerequisite.find((p: Any) => p.level)?.level;
      return warlock > 0 && ((typeof lv === 'number' ? lv : lv?.level) ?? 0) <= warlock;
    });
  }
  if (Array.isArray(f.feats)) featChoices(ctx, `${id}:feats`, step, section, f.feats);
  // "Magic Initiate; Cleric" and Magic Initiate with Cleric Spells chosen are the same thing: "Magic Initiate (Cleric)".
  const [featName, version] = String(f.name).split('; ');
  const alt = `${id}:spells:alt`;
  const chosen = f.additionalSpells?.length > 1 ? f.additionalSpells[Number(ctx.char.choices[alt]?.[0] ?? NaN)]?.name : undefined;
  const list = version ?? (chosen && spellListName(chosen));
  if (/must choose a different (?:spell list|school of magic) each time/i.test(text)) ctx.listFeats.push({ feat: featName, list: version, alt });
  additionalSpells(ctx, `${id}:spells`, step, section, f.additionalSpells, ctx.totalLevel, `${featName}${list ? ` (${list})` : ''} feat`, undefined, picked);
  ctx.depth--;
}

/** "Cleric Spells" → "Cleric" */
const spellListName = (name: string) => name.replace(/ spells$/i, '');

const REPEATABLE = /\b(?:feat|invocation|infusion) (?:more than once|multiple times)/i;
const isRepeatable = (e: Any): boolean => e.repeatable === true || REPEATABLE.test(JSON.stringify(e.entries ?? []));

/** A feat, Fighting Style, Maneuver… can be taken only once unless its text says otherwise. */
function finalizeOnce(ctx: Ctx) {
  const key = (e: Any) => String(e.name).split('; ')[0].toLowerCase();
  // Fighting Initiate's 2024 options are feats among optional features.
  const kindOf = (s: ChoiceSpec, o: Option) => `${o.entity!.category ? 'feat' : s.kind}:${key(o.entity!)}`;
  const specs = ctx.specs.filter((s) => s.kind === 'feat' || s.kind === 'optfeature');
  // Where each one was first taken; what comes fixed always stands.
  const fixed = new Set(ctx.fixedFeats.map((f) => `feat:${key(f)}`));
  const picks = new Map<string, number[]>();
  specs.forEach((s, i) => {
    const mine = new Set(ctx.char.choices[s.id] ?? []);
    for (const o of s.options) if (o.entity && mine.has(o.value)) picks.set(kindOf(s, o), [...(picks.get(kindOf(s, o)) ?? []), i]);
  });
  specs.forEach((s, i) => {
    const mine = new Set(ctx.char.choices[s.id] ?? []);
    for (const o of s.options) {
      if (!o.entity) continue;
      const k = kindOf(s, o);
      const others = (picks.get(k) ?? []).filter((j) => j !== i);
      if ((!others.length && !fixed.has(k)) || isRepeatable(o.entity)) continue;
      if (!mine.has(o.value)) {
        o.disabled = true;
        o.detail = 'you already have this';
      } else if (fixed.has(k) || others.some((j) => j < i)) {
        o.problem = `You already have ${o.label}, and it can only be taken once: choose a different one`;
        ctx.warnings.push({ step: s.step, text: `${s.section}: ${o.problem}`, spec: s.id });
      }
    }
  });
}

/**
 * "You can take this feat more than once, but you must choose a different spell list each time" (Magic Initiate);
 * the same for Elemental Adept's damage type, Agonizing Blast's cantrip and Lessons of the First Ones' feat.
 */
function finalizeListFeats(ctx: Ctx) {
  const listOf = (spec: ChoiceSpec | undefined) => {
    const o = spec?.options.find((x) => x.value === ctx.char.choices[spec.id]?.[0]);
    return o && spellListName(o.label);
  };
  const taken = ctx.listFeats.map((t) => {
    const spec = ctx.specs.find((s) => s.id === t.alt);
    return { ...t, spec, list: t.list ?? listOf(spec) };
  });
  taken.forEach((t, i) => {
    if (!t.spec) return;
    for (const o of t.spec.options) {
      const list = spellListName(o.label);
      const other = taken.findIndex((x, j) => j !== i && x.feat === t.feat && x.list === list);
      if (other < 0) continue;
      if (t.list !== list) {
        o.disabled = true;
        o.detail = `already chosen for your other ${t.feat}`;
      } else if (!taken[other].spec || other < i) {
        // Of two picks the later one is wrong; a list that comes fixed (Acolyte's Cleric) always stands.
        o.problem = `${list} is already chosen for your other ${t.feat}, choose a different one`;
        ctx.warnings.push({ step: t.spec.step, text: `${t.spec.section}: ${o.problem}`, spec: t.spec.id });
      }
    }
  });
}

/* -------------------------------------------------------- additional spells */

function spellFilterOptions(ctx: Ctx, filter: string): Option[] {
  const parts = Object.fromEntries(
    filter.split('|').map((p) => {
      const [k, v] = p.split('=');
      return [k.trim().toLowerCase(), (v ?? '').toLowerCase().split(';')];
    }),
  );
  let list = ctx.view.spells;
  if (parts.level) list = list.filter((s) => parts.level.includes(String(s.level)));
  if (parts.school) list = list.filter((s) => parts.school.includes(String(s.school).toLowerCase()));
  if (parts.class) {
    // The classes in your books; a class that isn't in them (e.g. Artificer) still has its list.
    const named = (from: Any[]) => from.filter((c) => parts.class.includes(String(c.name).toLowerCase()));
    const inBooks = named(ctx.view.classes);
    const classes = inBooks.length ? inBooks : named(ctx.view.data.classes);
    list = list.filter((s) => classes.some((c) => onClassList(ctx.view, s, c)));
  }
  if (parts.source) list = list.filter((s) => parts.source.includes(String(s.source).toLowerCase()));
  if (parts['components & miscellaneous']?.includes('ritual')) list = list.filter((s) => s.meta?.ritual);
  if (parts['spell attack']) list = list.filter((s) => s.spellAttack);
  if (parts['damage type']) list = list.filter((s) => (s.damageInflict ?? []).some((d: string) => parts['damage type'].includes(d.toLowerCase())));
  if (parts.range) list = list.filter((s) => parts.range.includes(String(s.range?.type).toLowerCase()));
  if (parts.components) list = list.filter((s) => !(parts.components.includes('!m') && s.components?.m));
  return list.map((s) => spellOption(s));
}

const SCHOOLS: Record<string, string> = { a: 'Abjuration', c: 'Conjuration', d: 'Divination', e: 'Enchantment', v: 'Evocation', i: 'Illusion', n: 'Necromancy', t: 'Transmutation' };

/** "level=0;1|class=Wizard|school=V" → "Wizard cantrips or level 1 spells (Evocation)" */
export function describeSpellFilter(filter: string, count: number): string {
  const parts = Object.fromEntries(filter.split('|').map((p) => p.split('=') as [string, string]));
  const levels = (parts.level ?? '').split(';').filter(Boolean).map(Number);
  const cls = parts.class ? `${parts.class.split(';').join('/')} ` : '';
  const plural = count > 1;
  const ritual = /=ritual\b/i.test(filter);
  let what: string;
  if (levels.length === 1 && levels[0] === 0) what = `${cls}cantrip${plural ? 's' : ''}`;
  else if (levels.length) what = `${cls}spell${plural ? 's' : ''} (${levels.map((l) => (l === 0 ? 'cantrip' : `level ${l}`)).join(', ')})`;
  else what = `${cls}spell${plural ? 's' : ''}`;
  if (ritual) what = what.replace(/spell/, 'ritual spell');
  if (parts.school) what += ` from the ${parts.school.split(';').map((x) => SCHOOLS[x.toLowerCase()] ?? x).join('/')} school`;
  return what;
}

export function spellOption(s: Any): Option {
  return { value: refOf(s), label: s.name, detail: s.level === 0 ? 'Cantrip' : `Level ${s.level}`, entity: s };
}

function collectSpellItems(node: any, out: any[]) {
  if (node == null) return;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collectSpellItems(n, out));
  else if (typeof node === 'object') {
    if (node.choose !== undefined || node.all !== undefined) out.push(node);
    else Object.values(node).forEach((n) => collectSpellItems(n, out));
  }
}

/** The same, with how often a spell can be cast for free: { daily: { "1e": [...] } } is once per Long Rest each, { rest: { 1: [...] } } once per rest. */
function spellGroups(val: any): { items: any[]; count?: string; rest?: 'long' | 'short' }[] {
  const all = (v: any) => {
    const items: any[] = [];
    collectSpellItems(v, items);
    return items;
  };
  if (!val || typeof val !== 'object' || Array.isArray(val) || val.choose !== undefined || val.all !== undefined) return [{ items: all(val) }];
  return Object.entries(val as Any).flatMap(([k, v]) =>
    (k === 'daily' || k === 'rest') && v && typeof v === 'object' && !Array.isArray(v)
      ? Object.entries(v as Any).map(([count, list]) => ({ items: all(list), count, rest: k === 'daily' ? ('long' as const) : ('short' as const) }))
      : [{ items: all(v) }],
  );
}

/** Collects what a class's or subclass's extra spells do to that class's own spell choices. */
interface ClassSpellGrants {
  /** Spells added to the list the class chooses from. */
  list: Set<string>;
  /** Spells you already have from the class (always prepared or known), so they aren't offered again. */
  have: Set<string>;
  /** Spellbook casters: the class whose spellbook gets "known" spells. */
  bookOf?: string;
}

/** A number of spells the class gets this way out of its Spells Known (2014 Bard's Magical Secrets). */
function knownPicksFrom(blocks: any[] | undefined, level: number): number {
  const items: any[] = [];
  for (const [k, v] of Object.entries((blocks?.[0]?.known ?? {}) as Any)) if (Number(k) <= level) collectSpellItems(v, items);
  return items.filter((it) => it.choose !== undefined).reduce((n, it) => n + (it.count ?? 1), 0);
}

/** `inherit`: the ability a feat increased, which some feats' spells are cast with. */
function additionalSpells(ctx: Ctx, id: string, step: StepId, section: string, blocks: any[] | undefined, gateLevel: number, from: string, grants?: ClassSpellGrants, inherit?: Ability[]) {
  if (!Array.isArray(blocks) || !blocks.length) return;
  let block = blocks[0];
  if (blocks.length > 1) {
    const alt = addSpec(ctx, {
      id: `${id}:alt`,
      step,
      section,
      label: 'Choose a spell option',
      count: 1,
      kind: 'alt',
      options: blocks.map((b, i) => ({ value: String(i), label: b.name ?? `Option ${i + 1}` })),
    });
    if (!alt.length) return;
    block = blocks[Number(alt[0])];
  }
  const cls = classOf(id);
  const own = block.ability;
  const abilities: Ability[] | undefined = own === 'inherit' ? inherit : Array.isArray(own?.choose) ? own.choose : typeof own === 'string' ? [own] : undefined;
  // Spells added to the list you choose from ("s3" = 3rd-level spells, "3" = from 3rd level)
  for (const [key, val] of Object.entries((block.expanded ?? {}) as Any)) {
    if (/^\d+$/.test(key) && Number(key) > gateLevel) continue;
    const items: any[] = [];
    collectSpellItems(val, items);
    const list = grants?.list ?? ctx.listSpells;
    for (const it of items) {
      if (typeof it === 'string') {
        const sp = resolveSpell(ctx.view, it);
        if (sp) list.add(refOf(sp));
      } else if (typeof it.all === 'string') spellFilterOptions(ctx, it.all).forEach((o) => list.add(o.value));
    }
  }
  const grant = (sp: Any, type: string, note: string) => {
    if (grants?.bookOf && type === 'known' && sp.level > 0) {
      ctx.g.bookSpells.push({ cls: grants.bookOf, ref: refOf(sp) });
      grants.have.add(refOf(sp));
      return;
    }
    ctx.g.alwaysSpells.push({ ref: refOf(sp), from, note, abilities, cls });
    // Innate castings don't stop you learning the spell, and a spellbook can still hold always-prepared spells.
    if (sp.level === 0 || (type !== 'innate' && !grants?.bookOf)) grants?.have.add(refOf(sp));
  };
  for (const type of ['innate', 'known', 'prepared'] as const) {
    const byLevel = block[type];
    if (!byLevel) continue;
    for (const [lvlKey, val] of Object.entries(byLevel as Any)) {
      const lvl = lvlKey === '_' ? 0 : Number(lvlKey.replace(/\D/g, ''));
      if (Number.isNaN(lvl) || lvl > gateLevel) continue;
      let n = 0;
      const groups = spellGroups(val);
      const free = groups.map(() => [] as string[]);
      for (const [gi, it] of groups.flatMap((x, i) => x.items.map((item) => [i, item] as const))) {
        if (typeof it === 'string') {
          const sp = resolveSpell(ctx.view, it);
          if (!sp) continue;
          grant(sp, type, type === 'prepared' ? 'always prepared' : type);
          free[gi].push(refOf(sp));
        } else if (it.choose !== undefined) {
          const filter: string | undefined = typeof it.choose === 'string' ? it.choose : it.choose.fromFilter;
          // Rune Shaper: "a number of runes equal to half your proficiency bonus (rounded down)"
          const count = it.halfProf ? Math.floor(ctx.env.prof / 2) : (it.count ?? it.choose.count ?? 1);
          const toBook = grants?.bookOf && type === 'known';
          const options = (filter !== undefined ? spellFilterOptions(ctx, filter) : ((it.choose.from ?? []) as string[]).map((r) => resolveSpell(ctx.view, r)).filter((s): s is Any => !!s).map(spellOption)).filter(
            (o) => !toBook || o.entity!.level > 0,
          );
          const vals = addSpec(ctx, {
            id: `${id}:${type}:${lvlKey}:${n++}`,
            step: 'spells',
            section: `${from}`,
            label: `Choose ${count} ${filter !== undefined ? describeSpellFilter(toBook ? filter.replace(/level=0;/i, 'level=') : filter, count) : `${it.what ?? 'spell'}${count > 1 ? 's' : ''}`}${toBook ? ' for your spellbook' : ''}`,
            count,
            kind: 'spell',
            options,
          });
          for (const r of vals) {
            const sp = ctx.view.findSpell(r);
            if (!sp) continue;
            grant(sp, type, type);
            free[gi].push(r);
          }
        }
      }
      groups.forEach((x, i) => {
        if (x.count && x.rest && free[i].length) ctx.g.freeCasts.push({ refs: free[i], each: x.count.endsWith('e'), count: x.count.replace(/e$/, ''), rest: x.rest, from });
      });
    }
  }
}

/* ---------------------------------------------------------------- species */

export function mergeSubrace(race: Any, sub: Any): Any {
  const out = clone(race);
  delete out.subraces;
  delete out.versions;
  out._subraceName = sub.name;
  const overwrite: Any = sub.overwrite ?? {};
  for (const [k, v] of Object.entries(sub)) {
    if (['name', 'source', 'raceName', 'raceSource', 'page', 'overwrite', 'srd', 'basicRules', 'reprintedAs'].includes(k)) continue;
    if (k === 'entries') {
      // A subrace trait marked { data: { overwrite: "Infernal Legacy" } } replaces that race trait instead of adding to it.
      const ents: any[] = [...(out.entries ?? [])];
      for (const e of v as any[]) {
        const i = e?.data?.overwrite ? ents.findIndex((x) => x?.name === e.data.overwrite) : -1;
        if (i >= 0) ents[i] = e;
        else ents.push(e);
      }
      out.entries = ents;
    } else if (k === 'ability' && out.ability && !overwrite.ability) {
      // Merge index-wise: race [{con:2}] + subrace [{wis:1}] => [{con:2, wis:1}]
      const sa = v as any[];
      out.ability = out.ability.length === 1 && sa.length >= 1 ? sa.map((s) => ({ ...out.ability[0], ...s })) : [...out.ability, ...sa];
    } else if (Array.isArray(v) && Array.isArray(out[k]) && !overwrite[k] && /Proficiencies$|^resist$|^additionalSpells$|^feats$/.test(k)) {
      out[k] = out[k].length === 1 && (v as any[]).length === 1 && typeof (v as any[])[0] === 'object' ? [{ ...out[k][0], ...(v as any[])[0] }] : [...out[k], ...(v as any[])];
    } else {
      out[k] = clone(v);
    }
  }
  return out;
}

/** What a to-do about the species' lineage points at (it isn't a choice in the list). */
export const LINEAGE = 'species:lineage';

export function variantOptions(race: Any): { value: string; label: string; entity: Any }[] {
  const subs = (race?.subraces ?? []).map((s: Any) => ({ value: s.name ? `${s.name}|${s.source}` : `|${s.source}`, label: s.name || 'Standard', entity: s }));
  const vers = (race?.versions ?? []).map((v: Any) => ({
    value: v.name,
    label:
      String(v.name)
        .replace(new RegExp(`^${escapeRegExp(race.name)}[;,]?\\s*`), '')
        .replace(/^\((.*)\)$/, '$1') || v.name,
    entity: v,
  }));
  return [...subs, ...vers];
}

export function resolveSpecies(view: DataView, char: Character): { base?: Any; species?: Any; needsVariant: boolean } {
  const base = view.findRace(char.species);
  if (!base) return { needsVariant: false };
  const variants = variantOptions(base);
  const v = variants.find((o) => o.value === char.speciesVariant);
  if (!v) {
    const subs: Any[] = base.subraces ?? [];
    // A single nameless subrace is just the race's standard traits: merge automatically.
    if (subs.length === 1 && !subs[0].name && !base.versions?.length) return { base, species: mergeSubrace(base, subs[0]), needsVariant: false };
    // Races with subraces (2014 Dwarf, Elf, Human…) need one picked; versions are required for 2024 lineages and templated variants.
    const needs = subs.length > 0 || (base.versions?.length > 0 && requiresVersion(base, char.levels.length));
    return { base, species: base, needsVariant: needs };
  }
  if (v.entity.raceName) return { base, species: mergeSubrace(base, v.entity), needsVariant: false };
  return { base, species: v.entity, needsVariant: false };
}

function requiresVersion(race: Any, level: number): boolean {
  // 2024 races like Elf/Tiefling/Dragonborn/Gnome/Goliath require a lineage/legacy/ancestry pick.
  if (race.edition === 'one' || race._versions?.some((v: Any) => v._abstract)) return true;
  // So does a trait that every version writes differently: it lists what to pick from (Kobold Legacy, the Custom Lineage's Variable Trait).
  // "When you reach 3rd level, choose one of the revelation options below" (Aasimar) can wait.
  const from = (e: any) => Number(/when you reach (\d+)\w\w level, choose/i.exec(stripTags(JSON.stringify(e.entries ?? '')))?.[1] ?? 1);
  return race.versions?.length > 1 && (race.entries ?? []).some((e: any) => e?.name && level >= from(e) && race.versions.every((v: Any) => !(v.entries ?? []).some((x: any) => x?.name === e.name)));
}

/** Do the versions of this species disagree here? Then it isn't known until one is picked (Kobold Legacy: a skill or a cantrip). */
const differs = (base: Any | undefined, key: string): boolean => (base?.versions ?? []).some((v: Any) => JSON.stringify(v[key] ?? null) !== JSON.stringify(base![key] ?? null));

/** "At 1st level, you are a Small creature. When you reach 5th level, you become a Medium creature." (Verdan): its size code at this level. */
function growsBySize(species: Any, level: number): string | undefined {
  const m = (species.entries ?? []).map((e: any) => /you are a (\w+) creature\. When you reach (\d+)\w\w level, you become a (\w+) creature/i.exec(stripTags(JSON.stringify(e?.entries ?? '')))).find(Boolean);
  return m && (level >= Number(m[2]) ? m[3] : m[1])[0].toUpperCase();
}

const BORING_TRAITS = new Set(['age', 'alignment', 'size', 'speed', 'languages', 'ability score increase', 'creature type', 'ability score increases']);

/* ------------------------------------------------------------------- main */

/** `scores`: the character's own, for prerequisites. `effective`: with what magic items make of them, for everything that uses the modifiers. */
export function analyze(char: Character, view: DataView, scores?: Record<Ability, number>, effective = scores): Analysis {
  const g = emptyGrants();
  g_current = g;
  const classLevels: Record<string, number> = {};
  for (const l of char.levels) {
    const n = (view.findClass(l.cls)?.name ?? '').toLowerCase();
    if (n) classLevels[n] = (classLevels[n] ?? 0) + 1;
  }
  const env: FormulaEnv = {
    totalLevel: char.levels.length,
    classLevels,
    mods: Object.fromEntries(ABILITIES.map((a) => [a, mod(effective?.[a] ?? 10)])),
    prof: 2 + Math.floor((Math.max(1, char.levels.length) - 1) / 4),
    walk: 30,
    scale: (clsName, id) => {
      const ref = char.classes.find((p) => view.findClass(p.ref)?.name.toLowerCase() === clsName.toLowerCase())?.ref;
      return ref ? scaleFromClass(view.findClass(ref), id, classLevel(char, ref)) : undefined;
    },
  };
  const ctx: Ctx = { char, view, specs: [], g, warnings: [], scores, totalLevel: char.levels.length, depth: 0, hasCasting: false, hasStyle: false, env, listSpells: new Set(), profSrc: [], insteadFrom: new Map(), late: [], taken: new Map(), listFeats: [], masterySpecs: [], fixedFeats: [] };
  const is2024 = char.settings.edition === '2024';

  // ---- Species
  const { base, species, needsVariant } = resolveSpecies(view, char);
  const bg = view.findBackground(char.background);
  ctx.species = species;
  ctx.openSpecies = needsVariant;
  // Known from the start, for the feats that ask for them.
  for (const pick of char.classes) {
    const cls = view.findClass(pick.ref);
    const level = classLevel(char, pick.ref);
    if (!cls || !level) continue;
    const from = Math.min(...(cls.classFeatures ?? []).filter((cf: any) => cf?.gainSubclassFeature).map((cf: any) => parseClassFeatureRef(cf.classFeature).level));
    const sub = level >= from ? (cls.subclasses ?? []).find((s: Any) => `${s.name}|${s.source}` === pick.subclass) : undefined;
    if (casterInfo(cls, sub)) ctx.hasCasting = true;
    if ([cls, sub].some((o) => [...(o?.featProgression ?? []), ...(o?.optionalfeatureProgression ?? [])].some((x: Any) => x.name === 'Fighting Style' && progressionAt(x.progression, level)))) ctx.hasStyle = true;
  }
  if (!char.species) ctx.warnings.push({ step: 'species', text: 'Choose a species' });
  else if (!base) ctx.warnings.push({ step: 'species', text: `Species "${labelOfValue(char.species)}" not found in the data` });
  else if (!view.allowed(base)) ctx.warnings.push({ step: 'species', text: `${base.name} (${base.source}) isn't in your enabled books` });
  if (needsVariant) ctx.warnings.push({ step: 'species', text: `Choose ${/^[aeiou]/i.test(base?.name) ? 'an' : 'a'} ${base?.name} variant/lineage`, spec: LINEAGE });

  if (species) {
    const sec = 'Species';
    env.walk = typeof species.speed === 'number' ? species.speed : species.speed?.walk ?? 30;
    // 2024: an older species' increases don't count, only the background's.
    if (!is2024) {
      if (species.lineage || (char.settings.customOrigin && species.ability)) {
        abilityChoices(ctx, 'species:ability', 'species', sec, ANY_INCREASE, species.name);
      } else {
        abilityChoices(ctx, 'species:ability', 'species', sec, species.ability, species.name);
      }
    }
    const grows = growsBySize(species, ctx.totalLevel);
    if (grows) g.size = grows;
    else if (Array.isArray(species.size) && species.size.length > 1) {
      addSpec(ctx, { id: 'species:size', step: 'species', section: sec, label: 'Choose your size', count: 1, kind: 'generic', options: species.size.map((s: string) => ({ value: s, label: ({ S: 'Small', M: 'Medium', L: 'Large', T: 'Tiny' } as Any)[s] ?? s })) });
    }
    // "Choose 2 of 2" isn't a choice: a slip in the data (2024 Plagueborn: "Deception or Stealth"), so the text decides.
    const pick = species.skillProficiencies?.length === 1 ? species.skillProficiencies[0].choose : undefined;
    const slip = pick?.from?.length > 1 && (pick.count ?? 1) >= pick.from.length && (species.entries ?? []).some((e: any) => traitProfs(e).length);
    const structured = (!!species.skillProficiencies && !slip) || !!species.skillToolLanguageProficiencies;
    if (!slip && !(needsVariant && differs(base, 'skillProficiencies'))) profChoices(ctx, 'species:skills', 'species', sec, species.skillProficiencies, 'skill');
    skillToolChoices(ctx, 'species:stl', 'species', sec, species.skillToolLanguageProficiencies);
    profChoices(ctx, 'species:langs', 'species', sec, species.languageProficiencies, 'language');
    profChoices(ctx, 'species:tools', 'species', sec, species.toolProficiencies, 'tool');
    profChoices(ctx, 'species:weapons', 'species', sec, species.weaponProficiencies, 'weapon');
    profChoices(ctx, 'species:armor', 'species', sec, species.armorProficiencies, 'armor');
    // Until a lineage/subrace is picked, only what all versions share is known.
    const open = (key: string) => needsVariant && (!base?.versions?.length || differs(base, key));
    if (!open('resist')) damageList(ctx, 'species:resist', 'species', sec, species.resist, g.resist, 'damage resistance');
    if (!open('immune')) damageList(ctx, 'species:immune', 'species', sec, species.immune, g.immune, 'damage immunity');
    if (!open('conditionImmune')) damageList(ctx, 'species:ci', 'species', sec, species.conditionImmune, g.conditionImmune, 'condition immunity');
    featChoices(ctx, 'species:feats', 'species', sec, species.feats);
    if (!open('additionalSpells')) additionalSpells(ctx, 'species:spells', 'species', sec, species.additionalSpells, Math.max(1, ctx.totalLevel), species.name);
    const raceNames = [base?.name, species._subraceName ? `${base?.name} (${species._subraceName})` : undefined].filter(Boolean) as string[];
    for (const e of species.entries ?? []) {
      if (!e?.name) continue;
      if (!BORING_TRAITS.has(String(e.name).toLowerCase())) g.features.push({ name: e.name, source: 'Species', entries: e.entries });
      let inFoundry = false;
      let found: Any | undefined;
      for (const rn of raceNames) {
        const fe = view.data.foundry.raceFeature.get(`${e.name}|${rn}|${base?.source}`.toLowerCase());
        if (fe) {
          inFoundry = !!(fe.entryData?.skillProficiencies || fe.entryData?.toolProficiencies);
          found = fe;
          break;
        }
      }
      applyFoundry(ctx, withOverride(found, SPECIES_TRAIT_OVERRIDES[`${e.name}|${base?.name}|${base?.source}`.toLowerCase()], e.name), `species:fd:${e.name}`, 'species', sec, Math.max(1, ctx.totalLevel), e.name, e.entries);
      const armor = traitArmor(e);
      if (armor) {
        g.naturalArmor.push({ ...armor, from: e.name });
        g.applied.push({ from: e.name, text: `AC can be ${[armor.base, ...armor.abilities.map((a) => a.toUpperCase())].join(' + ')}` });
      }
      g.strikes.push(...traitStrikes(e));
      if (/speed (?:is|isn't) (?:not )?reduced by wearing heavy armor/i.test(JSON.stringify(e.entries ?? ''))) g.heavyArmorOk = true;
      // Skills the data doesn't list, only the book text. Tools it does list aren't granted twice.
      if (!structured && !inFoundry) textProfChoices(ctx, `species:text:${e.name}`, 'species', sec, traitProfs(e).filter((t) => !species.toolProficiencies || t.parts.every((p) => p.cat === 'skill')));
    }
  }

  // ---- Background
  if (!char.background) ctx.warnings.push({ step: 'background', text: 'Choose a background' });
  if (bg) {
    const sec = 'Background';
    // 2024, a background from an older book: increase one score by 2 and another by 1, or three by 1, and gain an Origin feat if it doesn't provide a feat.
    const older = (list: any[] | undefined, instead: any[]) => (is2024 && !list?.length ? instead : list);
    abilityChoices(ctx, 'bg:ability', 'background', sec, older(bg.ability, ANY_INCREASE), bg.name);
    profChoices(ctx, 'bg:skills', 'background', sec, bg.skillProficiencies, 'skill');
    profChoices(ctx, 'bg:tools', 'background', sec, bg.toolProficiencies, 'tool');
    profChoices(ctx, 'bg:langs', 'background', sec, bg.languageProficiencies, 'language');
    skillToolChoices(ctx, 'bg:stl', 'background', sec, bg.skillToolLanguageProficiencies);
    featChoices(ctx, 'bg:feats', 'background', sec, older(bg.feats, [{ anyFromCategory: { category: ['O'], count: 1 } }]));
    additionalSpells(ctx, 'bg:spells', 'background', sec, bg.additionalSpells, ctx.totalLevel, bg.name);
    for (const e of bg.entries ?? []) {
      if (e?.name && /^feature:/i.test(e.name)) g.features.push({ name: e.name.replace(/^feature:\s*/i, ''), source: 'Background', entries: e.entries });
    }
  }

  // ---- 2024 origin languages: Common + two standard languages (PHB 2024, "Choose Languages")
  if (is2024) {
    g.languages.add('Common');
    profChoices(ctx, 'origin:langs', 'species', 'Languages', [{ choose: { from: languageNames(view, 'standard').filter((l) => l !== 'Common'), count: 2 } }], 'language');
  }

  // ---- Classes
  const classes: ClassState[] = [];
  if (!char.levels.length) ctx.warnings.push({ step: 'class', text: 'Choose a class' });
  const mods = env.mods;
  classOrder(char).forEach((ref, idx) => {
    const cls = view.findClass(ref);
    const level = classLevel(char, ref);
    if (!cls) {
      ctx.warnings.push({ step: 'class', text: `Class "${labelOfValue(ref)}" not found in the data` });
      return;
    }
    if (level === 0) return;
    if (!view.allowed(cls)) ctx.warnings.push({ step: 'class', text: `${cls.name} (${cls.source}) isn't in your enabled books` });
    const pick = char.classes.find((p) => p.ref === ref);
    const isFirst = idx === 0;
    const state: ClassState = { ref, cls, level, isFirst };
    const startSec = isFirst ? `${cls.name}: starting proficiencies` : `${cls.name}: multiclass proficiencies`;
    if (isFirst) {
      (cls.proficiency ?? []).forEach((a: Ability) => g.saves.add(a));
      recordProfs(ctx, 'save', cls.proficiency ?? [], `fixed:cls:${ref}:start:saves`, startSec, 'class');
      const sp = cls.startingProficiencies ?? {};
      addStringProfs(g, 'armor', sp.armor);
      addStringProfs(g, 'weapon', sp.weapons);
      if (sp.toolProficiencies) profChoices(ctx, `cls:${ref}:start:tools`, 'class', startSec, sp.toolProficiencies, 'tool');
      else addStringProfs(g, 'tool', sp.tools);
      profChoices(ctx, `cls:${ref}:start:skills`, 'class', startSec, sp.skills, 'skill');
    } else {
      const mc = cls.multiclassing?.proficienciesGained ?? {};
      addStringProfs(g, 'armor', mc.armor);
      addStringProfs(g, 'weapon', mc.weapons);
      if (mc.toolProficiencies) profChoices(ctx, `cls:${ref}:mc:tools`, 'class', startSec, mc.toolProficiencies, 'tool');
      else addStringProfs(g, 'tool', mc.tools);
      profChoices(ctx, `cls:${ref}:mc:skills`, 'class', startSec, mc.skills, 'skill');
    }

    // Subclass level
    for (const cf of cls.classFeatures ?? []) {
      if (typeof cf === 'object' && cf.gainSubclassFeature) {
        const p = parseClassFeatureRef(cf.classFeature);
        state.subclassLevel = Math.min(state.subclassLevel ?? 99, p.level);
      }
    }
    const sub = pick?.subclass ? (cls.subclasses ?? []).find((s: Any) => `${s.name}|${s.source}` === pick.subclass) : undefined;
    if (state.subclassLevel && level >= state.subclassLevel) {
      if (!sub) ctx.warnings.push({ step: 'class', text: `${cls.name}: choose ${/^[aeiou]/i.test(cls.subclassTitle ?? '') ? 'an' : 'a'} ${cls.subclassTitle ?? 'subclass'}`, spec: `subclass:${ref}` });
      else {
        state.sub = sub;
        if (!view.allowed(sub)) ctx.warnings.push({ step: 'class', text: `${sub.name} (${sub.source}) isn't in your enabled books` });
      }
    }

    // Class features
    const owners = [cls, ...(state.sub ? [state.sub] : [])];
    const hasOptProg = owners.some((o) => o.optionalfeatureProgression?.length);
    const feats = ((cls.classFeatures ?? []) as any[])
      .map((cf) => ({ gainsSub: typeof cf === 'object' && !!cf.gainSubclassFeature, p: parseClassFeatureRef(typeof cf === 'string' ? cf : cf.classFeature) }))
      // Optional class features from other books (e.g. Tasha's) only apply when that book is enabled.
      .filter(({ p }) => p.level <= level && (p.source === cls.source || inBooks(ctx, p.source)))
      .map((x) => ({ ...x, feat: view.data.classFeatures.get(classFeatureKey(x.p.name, x.p.className, x.p.classSource, x.p.level, x.p.source)) }));
    const without = replacements(ctx, ref, cls.name, feats.map((f) => ({ name: f.p.name, level: f.p.level, source: f.p.source, entries: f.feat?.entries })));
    for (const { p, feat, gainsSub } of feats) {
      if (without(p.name)) continue;
      const secLabel = `${cls.name} ${p.level}`;
      // 2014: "If you already have the Unarmored Defense feature, you can't gain it again from another class."
      if (!is2024 && p.name === 'Unarmored Defense') {
        const first = g.features.find((f) => f.name === p.name)?.source.replace(/ \d+$/, '');
        if (first) {
          g.applied.push({ from: `${secLabel}: ${p.name}`, text: `Unarmored Defense: you already have it from ${first}, so you don't gain it again` });
          continue;
        }
      }
      if (gainsSub && state.sub) {
        addSubclassFeatures(ctx, state, p.level, hasOptProg);
        continue;
      }
      g.features.push({ name: p.name, source: secLabel, entries: feat?.entries, level: p.level });
      applyFoundry(
        ctx,
        withOverride(
          view.data.foundry.classFeature.get(classFeatureKey(p.name, p.className, p.classSource, p.level, p.source)),
          CLASS_FEATURE_OVERRIDES[classOverrideKey(p.name, p.className, p.level, p.source)],
          p.name,
        ),
        `cls:${ref}:L${p.level}:${p.name}`,
        'class',
        `${cls.name} ${p.level}: ${p.name}`,
        level,
        `${cls.name} ${p.level}: ${p.name}`,
        feat?.entries,
      );
      handleFeatureChoices(ctx, state, p.name, p.level, feat, hasOptProg);
      if (p.name === 'Replicate Magic Item') magicItemPlans(ctx, state, p.level, feat);
      if (p.name === 'Wild Shape') wildShapeForms(ctx, state, p.level, feat);
    }

    // Feat / optional feature progressions
    for (const owner of owners) {
      for (const fp of owner.featProgression ?? []) {
        const count = progressionAt(fp.progression, level);
        if (!count) continue;
        const specId = `cls:${ref}:fp:${owner === cls ? '' : 'sub:'}${fp.name}`;
        // "You gain an Epic Boon feat or another feat of your choice for which you qualify."
        const boon = fp.name === 'Epic Boon';
        const vals = addSpec(ctx, {
          id: specId,
          step: 'class',
          section: `${cls.name}: ${fp.name}`,
          label: boon ? 'Choose an Epic Boon or another feat' : `Choose ${count === 1 ? 'a feat' : `${count} feats`} (${featCategoryNames(fp.category ?? [])})`,
          count,
          kind: 'feat',
          options: boon ? anyFeatOptions(ctx, (f) => f.category === 'EB') : featOptions(ctx, fp.category ?? null),
        });
        vals.forEach((r) => addFeat(ctx, r, specId, 'class', `${cls.name}: ${fp.name}`));
      }
      for (const op of owner.optionalfeatureProgression ?? []) {
        const count = progressionAt(op.progression, level);
        if (!count) continue;
        // Champion's second Fighting Style has the same name as the Fighter's own.
        const twin = owner !== cls && (cls.optionalfeatureProgression ?? []).some((x: Any) => x.name === op.name);
        optFeatureChoices(ctx, `cls:${ref}:of:${twin ? 'sub:' : ''}${op.name}`, 'class', cls.name, op, count, level, (o) => {
          const lv = o.prerequisite?.find((p: Any) => p.level)?.level;
          const need = typeof lv === 'number' ? lv : lv?.level;
          return !need || need <= level;
        });
      }
    }

    // Spellcasting
    const info = casterInfo(cls, state.sub);
    // A Spellcaster Sidekick's role decides whose spells it learns and what it casts them with.
    const role = info && !info.ability ? SIDEKICK_ROLES[char.choices[`cls:${ref}:L1:Spellcasting:fd:choose`]?.[0] ?? ''] : undefined;
    if (info) state.caster = { ...info, ...role };
    classes.push(state);
  });

  // Weapon Mastery (2024): choose kinds of weapons whose mastery property you can use.
  // After all classes, so weapon proficiencies from every class count; weapons you aren't proficient with aren't offered.
  for (const { ref, cls, level } of classes) {
    const masteryCount = progressionAt(cls.itemMasteriesProgression, level);
    if (masteryCount <= 0) continue;
    const wmFeat = (cls.classFeatures ?? []).map((cf: any) => parseClassFeatureRef(typeof cf === 'string' ? cf : cf.classFeature)).find((p: any) => p.name === 'Weapon Mastery');
    const wmLevel = wmFeat?.level ?? 1;
    const spec: ChoiceSpec = {
      id: `cls:${ref}:L${wmLevel}:Weapon Mastery:masteries`,
      step: 'class',
      section: `${cls.name} ${wmLevel}: Weapon Mastery`,
      label: `Choose ${masteryCount} kinds of weapons for Weapon Mastery`,
      count: masteryCount,
      kind: 'item',
      options: masteryOptions(ctx, cls.name === 'Barbarian'),
    };
    addMasteries(ctx, spec, cls.name);
  }

  // Spell choices (after all classes, so scores/mods are known)
  const classless = spellsWithoutClass(view);
  for (const st of classes) {
    const counts = st.caster ? spellCounts(st.caster, st.level, mods) : undefined;
    const sec = `${st.cls.name} spells`;
    // What the class and subclass grant decides what's left to choose, so work it out first (but list it last).
    const before = ctx.specs.length;
    const grants: ClassSpellGrants = { list: new Set(st.caster ? ctx.listSpells : []), have: new Set(), bookOf: counts?.spellbook ? st.ref : undefined };
    const clsSpells: Any[] | undefined = st.cls.additionalSpells;
    additionalSpells(ctx, `spells:${st.ref}:class`, 'spells', sec, clsSpells, st.level, clsSpells?.length === 1 && clsSpells[0].name ? `${st.cls.name}: ${clsSpells[0].name}` : st.cls.name, grants);
    if (st.sub) additionalSpells(ctx, `sub:${st.ref}:spells`, 'spells', sec, st.sub.additionalSpells, st.level, st.sub.name, grants);
    const granted = ctx.specs.splice(before);
    ctx.specs.push(...granted.filter((x) => x.kind === 'alt'));
    if (counts && (counts.maxLevel > 0 || counts.cantrips > 0)) {
      const own = st.caster!.lists ? spellFilterOptions(ctx, `class=${st.caster!.lists}`).map((o) => o.entity!) : [];
      const listed = own.length ? own : classSpellList(view, st.cls, st.sub, grants.list);
      const onList = new Set(listed.map(refOf));
      const unlisted = classless.filter((s) => !onList.has(refOf(s)));
      const list = [...listed, ...unlisted].filter((s) => !grants.have.has(refOf(s)));
      const option = (s: Any): Option => (onList.has(refOf(s)) ? spellOption(s) : { ...spellOption(s), noClassList: true });
      const upTo = list.filter((s) => s.level >= 1 && s.level <= counts.maxLevel).map(option);
      const n = (k: number, what: string) => `${k} ${what}${k === 1 ? '' : 's'}`;
      addSpec(ctx, { id: `spells:${st.ref}:cantrips`, step: 'spells', section: sec, label: `Choose ${n(counts.cantrips, 'cantrip')}`, count: counts.cantrips, kind: 'spell', options: list.filter((s) => s.level === 0).map(option) });
      if (counts.spellbook) {
        // As in the book, each level's new spells must be of a level you could cast then: a spell is greyed out
        // once there are as many of its level or higher as the class levels that allow them.
        const bookId = `spells:${st.ref}:book`;
        const caps = spellbookCaps(st.caster!, st.level);
        const picked = (char.choices[bookId] ?? []).map((v) => view.findSpell(v)?.level as number | undefined).filter((l): l is number => !!l);
        const atLeast = (k: number) => picked.filter((l) => l >= k).length;
        const tight = (lvl: number) => Array.from({ length: lvl - 1 }, (_, i) => i + 2).some((k) => atLeast(k) >= caps[k]);
        const full = Array.from({ length: counts.maxLevel - 1 }, (_, i) => i + 2).find((k) => atLeast(k) >= caps[k]);
        const book = addSpec(ctx, {
          id: bookId,
          step: 'spells',
          section: sec,
          label: `Spellbook: choose ${n(counts.known, 'spell')}${full ? ` (limit reached for level ${full}${full < counts.maxLevel ? '+' : ''} spells)` : ''}`,
          count: counts.known,
          kind: 'spell',
          options: upTo.map((o) => (!(char.choices[bookId] ?? []).includes(o.value) && tight(o.entity?.level ?? 0) ? { ...o, disabled: true } : o)),
        });
        for (let k = 2; k <= 9; k++)
          if (atLeast(k) > caps[k]) {
            ctx.warnings.push({ step: 'spells', text: `${sec}: your spellbook can have only ${caps[k]} spells of level ${k} or higher (you have ${atLeast(k)})`, spec: bookId });
            break;
          }
        const written = [...upTo.filter((o) => book.includes(o.value)), ...g.bookSpells.filter((x) => x.cls === st.ref).map((x) => spellOption(view.findSpell(x.ref)!))];
        spellMasteries(ctx, st, sec, written);
        const always = new Set(g.alwaysSpells.filter((x) => x.note === 'always prepared').map((x) => x.ref));
        // Players may leave preparing to themselves (ticking the circles on the sheet during play).
        if (!preparesOwn(char, st.ref)) addSpec(ctx, {
          id: `spells:${st.ref}:prepared`,
          step: 'spells',
          section: sec,
          label: `Prepare ${n(counts.prepared, 'spell')} from your spellbook`,
          count: counts.prepared,
          kind: 'spell',
          options: written.filter((o) => !always.has(o.value)),
        });
      } else if (counts.known > 0) {
        const known = counts.known - knownPicksFrom(clsSpells, st.level);
        const limit = schoolLimit(st);
        const vals = addSpec(ctx, {
          id: `spells:${st.ref}:known`,
          step: 'spells',
          section: sec,
          label: `Choose ${n(known, 'known spell')}${limit ? ` (at least ${known - limit.free} from ${limit.names})` : ''}`,
          count: known,
          kind: 'spell',
          options: upTo,
        });
        const off = limit ? vals.filter((v) => !limit.schools.includes(view.findSpell(v)?.school)).length : 0;
        if (limit && off > limit.free) ctx.warnings.push({ step: 'spells', text: `${sec}: only ${limit.free} can be from outside ${limit.names} (you have ${off})`, spec: `spells:${st.ref}:known` });
      } else if (counts.prepared > 0) {
        addSpec(ctx, { id: `spells:${st.ref}:prepared`, step: 'spells', section: sec, label: `Prepare ${n(counts.prepared, 'spell')}`, count: counts.prepared, kind: 'spell', options: upTo });
      }
      // Warlock's Mystic Arcanum: one spell each of 6th to 9th level
      for (const [from, byLevel] of Object.entries((st.cls.spellsKnownProgressionFixedByLevel ?? {}) as Any)) {
        if (Number(from) > st.level) continue;
        for (const [lvl, count] of Object.entries(byLevel as Record<string, number>)) {
          const vals = addSpec(ctx, {
            id: `spells:${st.ref}:arcanum:${lvl}`,
            step: 'spells',
            section: sec,
            label: `Mystic Arcanum: choose ${count} level ${lvl} spell${count > 1 ? 's' : ''}`,
            count,
            kind: 'spell',
            options: list.filter((s) => s.level === Number(lvl)).map(option),
          });
          vals.forEach((r) => g.alwaysSpells.push({ ref: r, from: 'Mystic Arcanum', note: '1/long rest', cls: st.ref }));
          if (vals.length) g.freeCasts.push({ refs: vals, each: true, count: '1', rest: 'long', from: 'Mystic Arcanum' });
        }
      }
    }
    ctx.specs.push(...granted.filter((x) => x.kind !== 'alt'));
  }

  // Multiclass prerequisites
  if (classes.length > 1 && scores) {
    for (const st of classes) {
      const problem = multiclassProblem(st.cls, scores);
      if (problem) ctx.warnings.push({ step: 'class', text: `${st.cls.name} multiclass requirement not met: ${problem}` });
    }
  }

  ctx.late.forEach((run) => run());
  finalizeProficiencies(ctx);
  finalizeMasteries(ctx);
  finalizeListFeats(ctx);
  finalizeFeats(ctx);
  finalizeOptions(ctx);
  finalizeOnce(ctx);

  // Equipment
  const gear = equipmentChoices(ctx.view, char, classes[0]?.cls, bg, (spec) => addSpec(ctx, spec));

  return { specs: ctx.specs, grants: g, species: species && needsVariant && differs(base, 'darkvision') ? { ...species, darkvision: undefined } : species, speciesBase: base, background: bg, classes, totalLevel: ctx.totalLevel, warnings: ctx.warnings, gear };
}

/** Is this book turned on? */
const inBooks = (ctx: Ctx, source: string) => ctx.char.settings.sources.some((x) => x.toUpperCase() === source.toUpperCase());

/**
 * Tasha's optional class features, some of which replace one of the class's own: "…which replaces the Favored Enemy feature".
 * Asks which of the two you have (the original until you pick), and returns which features you don't have because of it,
 * including the ones that only improve them ("Natural Explorer improvement").
 */
function replacements(ctx: Ctx, ref: string, owner: string, list: { name: string; level: number; source: string; entries: any }[]): (name: string) => boolean {
  const names = new Map<string, boolean>();
  for (const f of list) {
    const old = /which replaces the ([^{}]+?) feature/.exec(JSON.stringify(f.entries ?? ''))?.[1];
    const from = old && list.find((x) => x.name === old && x.level === f.level);
    if (!from) continue;
    const id = `cls:${ref}:L${f.level}:${from.name} or ${f.name}:replace`;
    const now = ctx.char.choices[id]?.[0] === f.name ? f.name : from.name;
    // The one you have now shows its text as a feature already.
    const option = (x: typeof f): Option => ({ value: x.name, label: x.name, detail: x === f ? f.source : undefined, entity: x.name === now ? undefined : { name: x.name, entries: x.entries } });
    addSpec(ctx, { id, step: 'class', section: `${owner} ${f.level}: ${from.name}`, label: `${from.name} or ${f.name}`, count: 1, kind: 'generic', options: [option(from), option(f)] });
    names.set(from.name, now === from.name);
    names.set(f.name, now === f.name);
  }
  return (name) => {
    const about = [...names].filter(([n]) => (name === n ? true : !names.has(name) && name.toLowerCase().includes(n.toLowerCase())));
    return about.length > 0 && about.every(([, have]) => !have);
  };
}

function addSubclassFeatures(ctx: Ctx, st: ClassState, atLevel: number, hasOptProg: boolean) {
  const sub = st.sub!;
  const find = (p: ReturnType<typeof parseSubclassFeatureRef>) => ctx.view.data.subclassFeatures.get(subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source));
  // A feature that only introduces others ("Beast Master": Ranger's Companion…) stands for them.
  const list = ((sub.subclassFeatures ?? []) as string[])
    .map(parseSubclassFeatureRef)
    .filter((p) => p.level === atLevel)
    .flatMap((p) => {
      const children = collectRefs(find(p)?.entries, 'refSubclassFeature').map(parseSubclassFeatureRef);
      return children.length ? children : [p];
    })
    .map((p) => ({ p, f: find(p) }))
    // Tasha's replacements only when that book is enabled
    .filter(({ p, f }) => p.source === sub.source || inBooks(ctx, p.source) || !/which replaces the/.test(JSON.stringify(f?.entries ?? '')));
  const owner = sub.shortName ?? sub.name;
  /** What a feature is made up of, however deep ("Dazzling Footwork": Dance Virtuoso, Unarmored Defense…). Its text shows them; their effects count too. */
  const parts = (p: ReturnType<typeof parseSubclassFeatureRef>) => {
    const all = [p];
    for (const x of all)
      for (const c of collectRefs(find(x)?.entries, 'refSubclassFeature').map(parseSubclassFeatureRef))
        if (!all.some((y) => y.name === c.name && y.level === c.level)) all.push(c);
    return all;
  };
  const without = replacements(ctx, st.ref, owner, list.map(({ p, f }) => ({ name: p.name, level: p.level, source: p.source, entries: f?.entries })));
  for (const { p, f } of list) {
    if (without(p.name)) continue;
    ctx.g.features.push({ name: p.name, source: `${owner} ${atLevel}`, entries: f?.entries, level: p.level });
    for (const x of parts(p))
      applyFoundry(
        ctx,
        withOverride(
          ctx.view.data.foundry.subclassFeature.get(subclassFeatureKey(x.name, x.className, x.classSource, x.scShort, x.scSource, x.level, x.source)),
          SUBCLASS_FEATURE_OVERRIDES[subclassOverrideKey(x.name, x.className, x.scShort, x.scSource, x.level, x.source)],
          x.name,
        ),
        `cls:${st.ref}:L${x.level}:${x.name}`,
        'class',
        `${owner} ${x.level}: ${x.name}`,
        st.level,
        `${owner} ${x.level}: ${x.name}`,
        find(x)?.entries,
      );
    handleFeatureChoices(ctx, st, p.name, p.level, f, hasOptProg);
    if (p.name === 'Improved Armorer') armorPlan(ctx, st, p.level, owner);
    if (p.name === "Ranger's Companion" || p.name === 'Primal Companion') beastCompanion(ctx, st, p.name, p.level, owner, f);
  }
}

/** Asks for beasts and puts them on the sheet, stat block and all. */
function beastChoice(ctx: Ctx, id: string, feature: string, source: string, level: number, label: string, count: number, beasts: Any[]) {
  const options = beasts.map((b): Option => ({ value: refOf(b), label: b.name, detail: beastCr(b) ? `CR ${beastCr(b)}` : undefined, entity: b }));
  for (const v of addSpec(ctx, { id, step: 'class', section: `${source}: ${feature}`, label, count, kind: 'beast', options })) {
    const b = ctx.view.findBeast(v)!;
    ctx.g.features.push({ name: `${feature}: ${b.name}`, source, entries: b.entries, level, pick: true });
  }
}

/** 2024 druids know a number of forms: how many, how strong and whether they fly is in the feature's Beast Shapes table. */
function wildShapeForms(ctx: Ctx, st: ClassState, level: number, feature: Any | undefined) {
  let rows: string[][] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === 'table' && n.colLabels?.includes('Known Forms')) rows = n.rows.map((r: any[]) => r.map((c) => stripTags(String(c))));
    else walk(n.entries);
  };
  walk(feature?.entries);
  const row = rows.filter((r) => Number(r[0]) <= st.level).at(-1);
  if (!row) return;
  // Circle of the Moon: "The maximum Challenge Rating for the form equals your Druid level divided by 3 (round down)."
  const moon = st.sub?.shortName === 'Moon' ? Math.floor(st.level / 3) : 0;
  const cr = moon > crValue(row[2]) ? String(moon) : row[2];
  const flies = row[3] === 'Yes';
  const forms = ctx.view.beasts.filter((b) => crValue(beastCr(b)) <= crValue(cr) && (flies || !canFly(b)));
  beastChoice(ctx, `cls:${st.ref}:L${level}:Wild Shape:forms`, 'Wild Shape', `${st.cls.name} ${level}`, level, `Choose ${row[1]} beast forms (CR ${cr} or lower${flies ? '' : ', no Fly Speed'})`, Number(row[1]), forms);
}

/** The beast at a Beast Master's side: one from the Monster Manual (2014), or one of the primal beasts its text names. */
function beastCompanion(ctx: Ctx, st: ClassState, name: string, level: number, owner: string, feature: Any | undefined) {
  const primal = [...JSON.stringify(feature?.entries ?? '').matchAll(/\{@creature ([^{}]+)\}/g)].map((m) => ctx.view.findBeast(m[1])).filter((b): b is Any => !!b);
  // "a beast that is no larger than Medium and that has a challenge rating of 1/4 or lower"
  const beasts = name === 'Primal Companion' ? primal : ctx.view.beasts.filter((b) => crValue(beastCr(b)) <= 1 / 4 && b.size?.every((s: string) => 'TSM'.includes(s)));
  beastChoice(ctx, `cls:${st.ref}:L${level}:${name}:beast`, name, `${owner} ${level}`, level, name === 'Primal Companion' ? 'Choose a primal beast' : 'Choose a beast companion (Medium or smaller, CR 1/4 or lower)', 1, beasts);
}

/** The magic items a 2024 Artificer can learn to make, from the feature's tables: each is open from an Artificer level. */
function planOptions(ctx: Ctx, st: ClassState, feature: Any | undefined): Map<string, Option> {
  const tables: { from: number; rows: any[] }[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const from = n.type === 'table' && /\(Artificer Level (\d+)\+\)/i.exec(n.caption ?? '')?.[1];
    if (from) tables.push({ from: Number(from), rows: n.rows ?? [] });
    else walk(n.entries);
  };
  walk(feature?.entries);
  const options = new Map<string, Option>();
  const add = (item: Any, from: number) => {
    if (!options.has(refOf(item))) options.set(refOf(item), { value: refOf(item), label: item.name, detail: `Level ${from}+`, entity: item });
  };
  for (const { from, rows } of tables.filter((t) => t.from <= st.level)) {
    for (const row of rows) {
      const cell = String(row?.[0] ?? '');
      const one = /\{@item ([^|}]+)\|([^|}]+)/.exec(cell);
      if (one) {
        const ref = `${one[1]}|${one[2]}`;
        // "+1 Weapon" is a rule that makes items; the plan is for any of them.
        const rule = ctx.view.data.magicVariants.find((v) => lcKey(v.name, v.source) === ref.toLowerCase());
        const item = ctx.view.findItem(ref) ?? (rule && { ...rule, entries: rule.entries ?? fillItemText(rule.inherits?.entries ?? [], { ...rule, ...rule.inherits }, []) });
        add(item ?? { name: one[1], source: one[2] }, from);
        continue;
      }
      // "Uncommon Wondrous Item that isn't cursed": each one is a plan of its own
      const filter = /\{@filter [^|}]+\|items\|([^}]+)\}/.exec(cell)?.[1];
      if (filter) for (const item of ctx.view.magicItems.filter((i) => fitsItemFilter(i, filter))) add(item, from);
    }
  }
  return new Map([...options].sort(([, a], [, b]) => a.label.localeCompare(b.label)));
}

const REPLICATE = 'Replicate Magic Item';
const plansId = (st: ClassState, level: number) => `cls:${st.ref}:L${level}:${REPLICATE}:plans`;

function magicItemPlans(ctx: Ctx, st: ClassState, level: number, feature: Any | undefined) {
  const options = planOptions(ctx, st, feature);
  const count = scaleFromClass(st.cls, 'plans-known', st.level) ?? 0;
  const picked = addSpec(ctx, { id: plansId(st, level), step: 'class', section: `${st.cls.name} ${level}: ${REPLICATE}`, label: `Choose ${count} magic item plans`, count, kind: 'item', options: [...options.values()] });
  for (const v of picked) {
    const o = options.get(v)!;
    ctx.g.features.push({ name: `${REPLICATE}: ${o.label}`, source: `${st.cls.name} ${level}`, entries: o.entity?.entries, level });
  }
}

/** Improved Armorer: "You learn an additional plan for your Replicate Magic Item feature, and it must be in the Armor category." */
function armorPlan(ctx: Ctx, st: ClassState, level: number, owner: string) {
  const at = (st.cls.classFeatures ?? []).map((cf: any) => parseClassFeatureRef(typeof cf === 'string' ? cf : cf.classFeature)).find((p: any) => p.name === REPLICATE);
  if (!at) return;
  const armor = (t: any) => ['LA', 'MA', 'HA', 'S'].includes(String(t ?? '').split('|')[0]);
  const id = `cls:${st.ref}:L${level}:Improved Armorer:plan`;
  const mine = ctx.char.choices[id] ?? [];
  const have = ctx.char.choices[plansId(st, at.level)] ?? [];
  const options = [...planOptions(ctx, st, ctx.view.data.classFeatures.get(classFeatureKey(at.name, at.className, at.classSource, at.level, at.source))).values()]
    .filter((o) => armor(o.entity?.type) || (o.entity?.requires ?? []).some((r: Any) => armor(r.type)))
    .map((o) => (!have.includes(o.value) ? o : mine.includes(o.value) ? { ...o, problem: `You already know the plan for ${o.label}: choose a different one` } : { ...o, disabled: true, detail: 'you already know this' }));
  const section = `${owner} ${level}: Improved Armorer`;
  for (const o of options) if (o.problem) ctx.warnings.push({ step: 'class', text: `${section}: ${o.problem}`, spec: id });
  for (const v of addSpec(ctx, { id, step: 'class', section, label: 'Choose an armor plan for Replicate Magic Item', count: 1, kind: 'item', options })) {
    const o = options.find((x) => x.value === v)!;
    ctx.g.features.push({ name: `${REPLICATE}: ${o.label}`, source: `${owner} ${level}`, entries: o.entity?.entries, level, pick: true });
  }
}

/** "type=!potion;!scroll|rarity=common|miscellaneous=!cursed" */
function fitsItemFilter(i: Any, filter: string): boolean {
  const code = String(i.type ?? '').split('|')[0];
  const is: Record<string, boolean> = { potion: code === 'P', scroll: code === 'SC', 'wondrous item': !!i.wondrous, cursed: !!i.curse };
  return filter.split('|').every((part) => {
    const [key, value = ''] = part.toLowerCase().split('=');
    if (!value || key === 'source') return true;
    if (key === 'rarity') return value.split(';').includes(String(i.rarity).toLowerCase());
    return value.split(';').every((x) => (x.startsWith('!') ? !is[x.slice(1)] : is[x]));
  });
}

/** Wizard 18 and 20: Spell Mastery and Signature Spells, picked from the spellbook. */
function spellMasteries(ctx: Ctx, st: ClassState, sec: string, inBook: Option[]) {
  const at = (l: number) => inBook.filter((o) => o.entity?.level === l);
  const ask = (id: string, name: string, level: number, count: number, options: Option[]) =>
    addSpec(ctx, { id: `spells:${st.ref}:${id}`, step: 'spells', section: `${sec}; ${name}`, label: `${name}: choose ${count === 1 ? `a level ${level} spell` : `${count} level ${level} spells`} from your spellbook`, count, kind: 'spell', options });
  const have = (name: string) => ctx.g.features.find((f) => f.name === name && f.source.startsWith(`${st.cls.name} `));
  const names = (refs: string[]) => refs.map((r) => labelOfValue(r)).join(', ');
  const mastery = have('Spell Mastery');
  if (mastery) {
    const text = JSON.stringify(mastery.entries ?? '');
    // 2024: "that have a casting time of an action. You always have those spells prepared". 2014: when you have them prepared.
    const action = /casting time of an action/i.test(text);
    const fits = (o: Option) => !action || (o.entity?.time ?? []).some((t: Any) => t.unit === 'action' && t.number === 1);
    const picks = [1, 2].flatMap((l) => ask(`mastery:${l}`, 'Spell Mastery', l, 1, at(l).filter(fits)));
    if (/always have those spells prepared/i.test(text)) picks.forEach((r) => ctx.g.alwaysSpells.push({ ref: r, from: 'Spell Mastery', note: 'always prepared', cls: st.ref }));
    if (picks.length) mastery.name = `Spell Mastery (${names(picks)})`;
  }
  const signature = have('Signature Spells');
  if (signature) {
    const picks = ask('signature', 'Signature Spells', 3, 2, at(3));
    picks.forEach((r) => ctx.g.alwaysSpells.push({ ref: r, from: 'Signature Spells', note: 'always prepared', cls: st.ref }));
    if (picks.length) signature.name = `Signature Spells (${names(picks)})`;
  }
}

function collectRefs(entries: any, type: string): string[] {
  const out: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === type) {
      out.push(n.subclassFeature ?? n.classFeature);
      return;
    }
    if (n.type === 'options') return; // options handled separately
    if (n.entries) walk(n.entries);
  };
  walk(entries);
  return out;
}

function handleFeatureChoices(ctx: Ctx, st: ClassState, name: string, level: number, feature: Any | undefined, hasOptProg: boolean) {
  const { cls, ref } = st;
  const base = `cls:${ref}:L${level}:${name}`;
  const section = `${cls.name} ${level}: ${name}`;

  if (name === 'Ability Score Improvement') {
    if (cls.edition === 'one') {
      const specId = `${base}:feat`;
      const vals = addSpec(ctx, { id: specId, step: 'class', section, label: 'Choose a feat (Ability Score Improvement is a feat)', count: 1, kind: 'feat', options: anyFeatOptions(ctx, (f) => f.name === 'Ability Score Improvement') });
      vals.forEach((r) => addFeat(ctx, r, specId, 'class', section));
    } else {
      const modeOpts: Option[] = [
        { value: 'asi2', label: '+2 to one ability', increase: { id: `${base}:abil`, weights: [2], from: [...ABILITIES] } },
        { value: 'asi11', label: '+1 to two abilities', increase: { id: `${base}:abil`, weights: [1, 1], from: [...ABILITIES] } },
      ];
      if (ctx.char.settings.feats) modeOpts.push({ value: 'feat', label: 'Take a feat instead' });
      const mode = addSpec(ctx, { id: base, step: 'class', section, label: 'Ability Score Improvement', count: 1, kind: 'alt', options: modeOpts })[0];
      if (mode === 'asi2' || mode === 'asi11') {
        const weights = mode === 'asi2' ? [2] : [1, 1];
        const vals = addSpec(ctx, { id: `${base}:abil`, step: 'class', section, label: mode === 'asi2' ? 'Choose an ability (+2)' : 'Choose two abilities (+1 each)', count: weights.length, weights, kind: 'ability', options: abilityOptions() });
        vals.forEach((a, i) => a && ctx.g.abilityBonus.push({ ability: a as Ability, amount: weights[i], from: `${cls.name} ${level} ASI`, cap: 20 }));
      } else if (mode === 'feat') {
        const specId = `${base}:feat`;
        const vals = addSpec(ctx, { id: specId, step: 'class', section, label: 'Choose a feat', count: 1, kind: 'feat', options: anyFeatOptions(ctx, (f) => f.name === 'Ability Score Improvement') });
        vals.forEach((r) => addFeat(ctx, r, specId, 'class', section));
      }
    }
    return;
  }

  // "options" blocks inside the feature text (e.g. Divine Order, Primal Order, Pact Boon 2014)
  const optionBlocks: Any[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === 'options') optionBlocks.push(n);
    else if (n.entries) walk(n.entries);
  };
  walk(feature?.entries);
  optionBlocks.forEach((ob, i) => {
    // Without a number, they're all yours (Path of the Kensei) or picked each time you use the feature (Blade Flourish).
    if (!ob.count) return;
    const ents: Any[] = ob.entries ?? [];
    const foundryOf = new Map<string, Any | undefined>();
    if (hasOptProg && ents.every((e) => e.type === 'refOptionalfeature')) return;
    const opts: Option[] = ents
      .map((e) => {
        if (e.type === 'refClassFeature') {
          const p = parseClassFeatureRef(e.classFeature);
          const key = classFeatureKey(p.name, p.className, p.classSource, p.level, p.source);
          foundryOf.set(p.name, withOverride(ctx.view.data.foundry.classFeature.get(key), CLASS_FEATURE_OVERRIDES[classOverrideKey(p.name, p.className, p.level, p.source)], p.name));
          return { value: p.name, label: p.name, entity: ctx.view.data.classFeatures.get(key) };
        }
        if (e.type === 'refSubclassFeature') {
          const p = parseSubclassFeatureRef(e.subclassFeature);
          const key = subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source);
          foundryOf.set(
            p.name,
            withOverride(ctx.view.data.foundry.subclassFeature.get(key), SUBCLASS_FEATURE_OVERRIDES[subclassOverrideKey(p.name, p.className, p.scShort, p.scSource, p.level, p.source)], p.name),
          );
          return { value: p.name, label: p.name, entity: ctx.view.data.subclassFeatures.get(key) };
        }
        if (e.type === 'refOptionalfeature') {
          const o = ctx.view.findOptionalFeature(e.optionalfeature);
          if (!o || !ctx.view.allowed(o)) return null; // only options from the chosen books
          return { value: parseRef(e.optionalfeature).name, label: parseRef(e.optionalfeature).name, entity: o };
        }
        if (e.name) return { value: e.name, label: e.name, entity: e };
        return null;
      })
      .filter(Boolean) as Option[];
    if (!opts.length) return;
    const count: number = ob.count;
    const vals = addSpec(ctx, { id: `${base}:opt${i}`, step: 'class', section, label: `Choose ${count} option${count > 1 ? 's' : ''}`, count, kind: 'generic', options: opts });
    vals.forEach((v) => {
      const o = opts.find((x) => x.value === v);
      ctx.g.features.push({ name: `${name}: ${v}`, source: `${cls.name} ${level}`, entries: o?.entity?.entries, level });
      applyFoundry(ctx, foundryOf.get(v), `${base}:opt${i}:${v}`, 'class', section, st.level, `${name}: ${v}`, o?.entity?.entries);
      additionalSpells(ctx, `${base}:opt${i}:${v}:spells`, 'spells', v, o?.entity?.additionalSpells, st.level, v);
    });
  });
}

/**
 * 2014 Eldritch Knight and Arcane Trickster: most spells must come from two schools; one is free,
 * plus those learned at 8th, 14th and 20th level.
 */
function schoolLimit(st: ClassState): { schools: string[]; names: string; free: number } | undefined {
  if (st.sub?.source !== 'PHB') return undefined;
  const free = 1 + [8, 14, 20].filter((l) => st.level >= l).length;
  if (st.sub.shortName === 'Eldritch Knight') return { schools: ['A', 'V'], names: 'Abjuration or Evocation', free };
  if (st.sub.shortName === 'Arcane Trickster') return { schools: ['E', 'I'], names: 'Enchantment or Illusion', free };
  return undefined;
}

/** "Leave prepared spells for me to fill in" for spellbook casters (Wizard). */
export function preparesOwn(char: Character, classRef: string): boolean {
  return (char.choices[`spells:${classRef}:prepared-manual`] ?? [])[0] === '1';
}

export function multiclassProblem(cls: Any, scores: Record<Ability, number>): string | null {
  const req = cls.multiclassing?.requirements;
  if (req) {
    const label = ([a, n]: [string, unknown]) => `${a.toUpperCase()} ${n}`;
    const meets = ([a, n]: [string, unknown]) => scores[a as Ability] >= (n as number);
    // Each "or" group lists alternatives: Fighter's [{ str: 13, dex: 13 }] is STR 13 or DEX 13.
    const fails = [
      ...Object.entries(req).filter((e) => typeof e[1] === 'number' && !meets(e)).map(label),
      ...((req.or ?? []) as Any[]).map((o) => Object.entries(o)).filter((g) => !g.some(meets)).map((g) => g.map(label).join(' or ')),
    ];
    return fails.length ? fails.join(' & ') : null;
  }
  // 2024: 13 in each primary ability (primaryAbility is a list of alternatives)
  const prim: Any[] | undefined = cls.primaryAbility;
  if (Array.isArray(prim) && prim.length) {
    const ok = prim.some((o) => Object.keys(o).every((a) => scores[a as Ability] >= 13));
    return ok ? null : prim.map((o) => Object.keys(o).map((a) => `${a.toUpperCase()} 13`).join(' & ')).join(' or ');
  }
  return null;
}
