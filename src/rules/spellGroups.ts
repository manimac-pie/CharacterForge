/**
 * What the Spells step shows: one group per spellcasting class, plus one for spells from elsewhere (species, feats…).
 * Each group has the lists you fill (Cantrips, Spellbook, Prepared…) and the spells you have without choosing them.
 */
import { stripTags } from '../data/tags';
import { type Any, refOf } from '../data/util';
import type { Sheet } from './derive';
import { maxSpellLevel } from './spellcasting';
import type { ChoiceSpec } from './types';

type ClassState = Sheet['analysis']['classes'][number];

/** A spell you have without choosing it. */
export interface GivenSpell {
  spell: Any;
  /** Where it comes from, short: "Devotion", "Paladin", "Tiefling". */
  from: string;
  /** "Always prepared", "Innate", "Known" */
  how: string;
}

export interface SpellList {
  /** The choice's id, or "<group>:given" for a list with nothing to choose. */
  id: string;
  spec?: ChoiceSpec;
  role: 'cantrips' | 'book' | 'prepared' | 'known' | 'arcanum' | 'other' | 'given';
  /** Tab label. */
  label: string;
  /** Second line of the tab, when the label alone doesn't say which spells ("level 6"). */
  hint?: string;
  /** Heading over your spells. */
  title: string;
  /** A limit the rules add to this choice ("at least 5 from Abjuration/Evocation"). */
  note?: string;
  given: GivenSpell[];
}

export interface SpellGroup {
  key: string;
  name: string;
  st?: ClassState;
  lists: SpellList[];
  /** Choices that aren't spells (which circle's spells you get…). */
  questions: ChoiceSpec[];
}

const HOW: Record<string, string> = { 'always prepared': 'Always prepared', innate: 'Innate', known: 'Known' };
const ROLES: Record<string, Pick<SpellList, 'role' | 'label' | 'title'>> = {
  cantrips: { role: 'cantrips', label: 'Cantrips', title: 'Cantrips' },
  book: { role: 'book', label: 'Spellbook', title: 'Spellbook' },
  prepared: { role: 'prepared', label: 'Prepared', title: 'Prepared spells' },
  known: { role: 'known', label: 'Known', title: 'Known spells' },
};

/** "cantrips", "level 2", or nothing when the options are of several levels. */
function levelHint(spec: ChoiceSpec): string | undefined {
  const levels = [...new Set(spec.options.map((o) => o.entity?.level as number | undefined))];
  if (levels.length !== 1 || levels[0] === undefined) return undefined;
  return levels[0] === 0 ? 'cantrips' : `level ${levels[0]}`;
}

function toList(spec: ChoiceSpec, st?: ClassState): SpellList {
  const note = /\(([^()]*(?:limit|at least)[^()]*)\)$/.exec(spec.label)?.[1];
  const own = st && spec.id.startsWith(`spells:${st.ref}:`) ? spec.id.slice(`spells:${st.ref}:`.length) : '';
  if (ROLES[own]) return { id: spec.id, spec, ...ROLES[own], note, given: [] };
  if (own.startsWith('arcanum:')) return { id: spec.id, spec, role: 'arcanum', label: 'Arcanum', hint: levelHint(spec), title: 'Mystic Arcanum', given: [] };
  const name = spec.section.replace(/^[^;]+;\s*/, '');
  return { id: spec.id, spec, role: 'other', label: name, hint: levelHint(spec), title: name, given: [] };
}

export function spellGroups(sheet: Sheet, choices: Record<string, string[]>): SpellGroup[] {
  const specs = sheet.analysis.specs.filter((s) => s.step === 'spells');
  const casters = sheet.analysis.classes.filter((c) => c.caster);
  const picked = new Set(specs.filter((s) => s.kind === 'spell').flatMap((s) => choices[s.id] ?? []));
  const given = sheet.alwaysSpells.filter((a) => !picked.has(refOf(a.spell)));
  const used = new Set<string>();

  const build = (key: string, name: string, own: ChoiceSpec[], mine: typeof given, st?: ClassState): SpellGroup => {
    const lists = own.filter((s) => s.kind === 'spell').map((s) => toList(s, st));
    const short = (from: string) => (st?.sub && from === st.sub.name ? (st.sub.shortName ?? from) : from.replace(/^[^;:]+[;:]\s*/, ''));
    const rest: GivenSpell[] = [];
    for (const a of mine) {
      const g: GivenSpell = { spell: a.spell, from: short(a.from), how: HOW[a.note ?? ''] ?? a.note ?? '' };
      const home = a.spell.level === 0 ? lists.find((l) => l.role === 'cantrips') : lists.find((l) => l.role === 'prepared' || l.role === 'known');
      (home?.given ?? rest).push(g);
    }
    if (rest.length) lists.push({ id: `${key}:given`, role: 'given', label: lists.length ? 'Always there' : 'Your spells', title: 'Always prepared & innate', given: rest });
    return { key, name, st, lists, questions: own.filter((s) => s.kind !== 'spell') };
  };

  const groups = casters.map((st) => {
    const own = specs.filter((s) => s.id.startsWith(`spells:${st.ref}:`) || s.id.startsWith(`sub:${st.ref}:`));
    const mine = given.filter((a) => a.from === st.cls.name || a.from.startsWith(`${st.cls.name}: `) || (st.sub && a.from === st.sub.name));
    own.forEach((s) => used.add(s.id));
    mine.forEach((a) => used.add(refOf(a.spell)));
    return build(st.ref, st.cls.name, own, mine, st);
  });
  groups.push(
    build(
      'other',
      'Other spells',
      specs.filter((s) => !used.has(s.id)),
      given.filter((a) => !used.has(refOf(a.spell))),
    ),
  );
  return groups.filter((g) => g.lists.length || g.questions.length);
}

/** The value of a choice after clicking `ref`; undefined when it can't be added. One-spell choices swap. */
export function togglePick(spec: ChoiceSpec, value: string[], ref: string): string[] | undefined {
  if (value.includes(ref)) return value.filter((x) => x !== ref);
  const opt = spec.options.find((o) => o.value === ref);
  if (!opt || opt.disabled) return undefined;
  if (spec.count === 1) return [ref];
  const valid = value.filter((x) => spec.options.some((o) => o.value === x));
  return valid.length < spec.count ? [...valid, ref] : undefined;
}

/** The next spell level this class reaches, and the class level that gives it. */
export function nextSpellLevel(st: ClassState): { spellLevel: number; classLevel: number } | undefined {
  const now = maxSpellLevel(st.caster!, st.level);
  for (let l = st.level + 1; l <= 20; l++) {
    const max = maxSpellLevel(st.caster!, l);
    if (max > now) return { spellLevel: max, classLevel: l };
  }
  return undefined;
}

/** The class's (or subclass's) own Spellcasting or Pact Magic text. */
export function castingFeature(sheet: Sheet, st: ClassState): { name: string; source: string; entries: unknown[] } | undefined {
  const by = [st.cls.name, st.sub?.shortName, st.sub?.name].filter(Boolean).map((n) => `${n} `);
  const f = sheet.analysis.grants.features.find((x) => /^(spellcasting|pact magic)$/i.test(x.name) && by.some((n) => x.source.startsWith(n)) && x.entries?.length);
  return f && { name: f.name, source: f.source, entries: f.entries! };
}

/** All the text in book entries, as plain paragraphs. */
function plainText(node: unknown): string {
  if (typeof node === 'string') return stripTags(node);
  if (Array.isArray(node)) return node.map(plainText).join('\n');
  const n = node as Any | null;
  return n && typeof n === 'object' ? plainText([n.entries, n.items, n.entry].filter(Boolean)) : '';
}

/** The book's sentence on which spell levels you can choose from, word for word. */
export function slotRule(entries: unknown[], role: SpellList['role']): string | undefined {
  const all = (plainText(entries).match(/[^.\n]*\bof a level\b[^.\n]*\bslot[^.\n]*\./gi) ?? []).map((s) => s.trim());
  // Wizards have one rule for the spellbook ("Each of these spells…") and one for preparing.
  const each = all.find((s) => /^each of these/i.test(s));
  if (role === 'book') return each ?? all[0];
  return all.find((s) => s !== each && !/^(additionally|the new spell)/i.test(s)) ?? all[0];
}
