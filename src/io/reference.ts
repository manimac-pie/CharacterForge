/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Reference content for the extra PDF pages: the features, traits and feats with the part of their book text that matters
 * in play (rules/relevant.ts), and every spell with its full text, converted from 5etools entries into simple styled blocks.
 */
import { customLine } from '../data/customItem';
import { stripTags } from '../data/tags';
import { type Any, refOf } from '../data/util';
import type { Sheet } from '../rules/derive';
import { relevant } from '../rules/relevant';

export interface Run {
  t: string;
  b?: boolean;
  i?: boolean;
}
export interface Block {
  runs: Run[];
  indent?: number;
  bullet?: boolean;
  heading?: boolean;
}

export interface RefFeature {
  name: string;
  level?: number;
  blocks: Block[];
}
export interface RefSpell {
  name: string;
  level: number;
  school: string;
  from: string;
  castingTime: string;
  range: string;
  duration: string;
  components: string;
  concentration: boolean;
  ritual: boolean;
  source: string;
  page?: number;
  blocks: Block[];
}
export interface Reference {
  featureGroups: { title: string; items: RefFeature[] }[];
  spellcasting?: { className: string; ability: string; dc: string; attack: string };
  spellLevels: { level: number; slots: number; pact?: number; items: RefSpell[] }[];
}

const SCHOOL: Record<string, string> = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };

/* ------------------------------------------------------------------ text */

/** Inline text with {@b}/{@i} kept as styling; every other tag becomes its display text. */
export function inlineRuns(text: string, base: { b?: boolean; i?: boolean } = {}): Run[] {
  const runs: Run[] = [];
  const re = /\{@(b|bold|i|italic) ((?:[^{}]|\{[^{}]*\})*)\}/g;
  let last = 0;
  for (const m of String(text ?? '').matchAll(re)) {
    if (m.index! > last) runs.push({ t: stripTags(text.slice(last, m.index)), ...base });
    const bold = m[1] === 'b' || m[1] === 'bold';
    runs.push({ t: stripTags(m[2]), b: base.b || bold, i: base.i || !bold });
    last = m.index! + m[0].length;
  }
  if (last < String(text ?? '').length) runs.push({ t: stripTags(String(text).slice(last)), ...base });
  return runs.filter((r) => r.t);
}

export function entriesToBlocks(entries: any, indent = 0, depth = 1): Block[] {
  const out: Block[] = [];
  const list = Array.isArray(entries) ? entries : entries ? [entries] : [];
  for (const e of list) {
    if (e == null) continue;
    if (typeof e === 'string') {
      out.push({ runs: inlineRuns(e), indent });
      continue;
    }
    switch (e.type) {
      case 'list':
        for (const it of e.items ?? []) {
          if (typeof it === 'string') out.push({ runs: inlineRuns(it), indent: indent + 1, bullet: true });
          else if (it.type === 'item' || it.type === 'itemSub') {
            const lead: Run[] = it.name ? [{ t: `${stripTags(it.name)} `, b: true, i: true }] : [];
            const first = it.entry ?? (typeof it.entries?.[0] === 'string' ? it.entries[0] : '');
            out.push({ runs: [...lead, ...inlineRuns(first)], indent: indent + 1, bullet: true });
            if (it.entries) out.push(...entriesToBlocks(typeof it.entries[0] === 'string' ? it.entries.slice(1) : it.entries, indent + 2, depth + 1));
          } else out.push(...entriesToBlocks([it], indent + 1, depth + 1));
        }
        break;
      case 'table': {
        if (e.caption) out.push({ runs: [{ t: stripTags(e.caption), b: true }], indent });
        if (e.colLabels) out.push({ runs: [{ t: e.colLabels.map((c: string) => stripTags(c)).join('  |  '), b: true }], indent });
        for (const r of e.rows ?? []) {
          const cells = (Array.isArray(r) ? r : r.row ?? []).map((c: any) =>
            typeof c === 'string' || typeof c === 'number' ? stripTags(String(c)) : c?.roll ? String(c.roll.exact ?? `${c.roll.min}–${c.roll.max}`) : blocksText(entriesToBlocks([c])),
          );
          out.push({ runs: [{ t: cells.join('  |  ') }], indent: indent + 1 });
        }
        break;
      }
      case 'inset':
      case 'insetReadaloud':
      case 'quote':
        if (e.name) out.push({ runs: [{ t: stripTags(e.name), b: true }], indent: indent + 1 });
        out.push(...entriesToBlocks(e.entries, indent + 1, depth + 1));
        break;
      case 'item': {
        const lead: Run[] = e.name ? [{ t: `${stripTags(e.name)} `, b: true, i: true }] : [];
        out.push({ runs: [...lead, ...inlineRuns(e.entry ?? '')], indent });
        if (e.entries) out.push(...entriesToBlocks(e.entries, indent, depth + 1));
        break;
      }
      case 'refClassFeature':
      case 'refSubclassFeature':
      case 'refOptionalfeature':
        out.push({ runs: [{ t: String(e.classFeature ?? e.subclassFeature ?? e.optionalfeature ?? '').split('|')[0], b: true }], indent });
        break;
      case 'abilityDc':
        out.push({ runs: [{ t: `${e.name} save DC = 8 + your Proficiency Bonus + your ${(e.attributes ?? []).join('/').toUpperCase()} modifier`, b: true }], indent });
        break;
      case 'abilityAttackMod':
        out.push({ runs: [{ t: `${e.name} attack modifier = your Proficiency Bonus + your ${(e.attributes ?? []).join('/').toUpperCase()} modifier`, b: true }], indent });
        break;
      case 'image':
      case 'gallery':
      case 'statblock':
      case 'hr':
        break;
      default: {
        const kids: any[] = e.entries ?? [];
        if (e.name && typeof kids[0] === 'string') {
          out.push({ runs: [{ t: `${stripTags(e.name)}. `, b: true, i: true }, ...inlineRuns(kids[0])], indent });
          out.push(...entriesToBlocks(kids.slice(1), indent, depth + 1));
        } else {
          if (e.name) out.push({ runs: [{ t: stripTags(e.name), b: true }], indent, heading: true });
          out.push(...entriesToBlocks(kids, indent, depth + 1));
        }
      }
    }
  }
  return out;
}

export function blocksText(blocks: Block[]): string {
  return blocks.map((b) => `${'  '.repeat(b.indent ?? 0)}${b.bullet ? '• ' : ''}${b.runs.map((r) => r.t).join('')}`).join('\n');
}

/* ---------------------------------------------------------------- spells */

const unit = (u: string, n: number) => (u === 'bonus' ? 'Bonus Action' : u === 'action' ? 'Action' : u === 'reaction' ? 'Reaction' : `${u}${n > 1 ? 's' : ''}`);
export const spellTime = (s: Any) => (s.time ?? []).map((t: Any) => `${t.number} ${unit(t.unit, t.number)}`).join(' or ');
export function spellRange(s: Any): string {
  const r = s.range ?? {};
  const d = r.distance ?? {};
  if (r.type === 'special') return 'Special';
  if (d.type === 'self') return r.type === 'point' ? 'Self' : `Self (${d.amount}-ft ${r.type})`;
  if (['touch', 'sight', 'unlimited'].includes(d.type)) return d.type[0].toUpperCase() + d.type.slice(1);
  return `${d.amount ?? ''} ${d.type === 'feet' ? 'ft' : d.type ?? ''}`.trim();
}
export function spellComponents(s: Any): string {
  const c = s.components ?? {};
  return [c.v && 'V', c.s && 'S', c.m && `M (${typeof c.m === 'string' ? c.m : c.m.text})`].filter(Boolean).join(', ');
}
export function spellDuration(s: Any): string {
  return (s.duration ?? [])
    .map((d: Any) =>
      d.type === 'instant'
        ? 'Instantaneous'
        : d.type === 'permanent'
          ? 'Until dispelled'
          : d.type === 'special'
            ? 'Special'
            : `${d.concentration ? 'Concentration, up to ' : ''}${d.duration?.amount} ${d.duration?.type}${(d.duration?.amount ?? 0) > 1 ? 's' : ''}`,
    )
    .join(' or ');
}

/* ------------------------------------------------------------- reference */

/** The mastery properties you can use now: only those of weapons you have with you, each once with the weapons it's for. */
export function carriedMasteries(sheet: Pick<Sheet, 'masteries'>): { mastery: string; weapons: string[]; entries: unknown[] }[] {
  const mine = sheet.masteries.filter((m) => m.carried);
  return [...new Set(mine.map((m) => m.mastery))].map((mastery) => {
    const of = mine.filter((m) => m.mastery === mastery);
    return { mastery, weapons: [...new Set(of.map((m) => m.carried!))], entries: of[0].entries };
  });
}

export function buildReference(sheet: Sheet): Reference {
  // Features grouped by where they come from
  const featureGroups: Reference['featureGroups'] = [];
  const groupOf = (src: string) => {
    if (src === 'Species') return `Species traits · ${sheet.speciesLine}`;
    if (src === 'Background') return `Background feature · ${sheet.backgroundLine}`;
    if (src === 'Feat') return 'Feats';
    const m = /^(.+?) (\d+)$/.exec(src);
    return `${m ? m[1] : src.replace(/:.*$/, '')} features`;
  };
  // "Destroy Undead (CR 1)" takes the place of "Destroy Undead (CR 1/2)".
  const owner = (f: { source: string }) => f.source.replace(/ \d+$/, '');
  const grows = (name: string) => /^(.+) \((?:CR [\d/]+|\d*d\d+|\d+(?: dice?| die)?|(?:two|three) uses)\)$/.exec(name)?.[1];
  for (const f of sheet.features) {
    // A species trait that starts at a later level isn't yours yet.
    if (f.source === 'Species' && sheet.speciesNotes.locked.has(f.name)) continue;
    const stem = grows(f.name);
    if (stem && sheet.features.findLast((x) => owner(x) === owner(f) && grows(x.name) === stem) !== f) continue;
    const blocks = entriesToBlocks(relevant(f.name, f.entries, sheet.reading(f)));
    if (!blocks.length) continue;
    const title = groupOf(f.source);
    let g = featureGroups.find((x) => x.title === title);
    if (!g) featureGroups.push((g = { title, items: [] }));
    if (g.items.some((x) => x.name === f.name)) continue;
    // A pick the book says nothing more about is part of the name: "Favored Enemy (Aberrations)".
    const picks = sheet.features.filter((x) => owner(x) === owner(f) && x.name.startsWith(`${f.name}: `) && !x.entries?.length).map((x) => x.name.slice(f.name.length + 2));
    const startsAt = f.source === 'Species' ? sheet.speciesUnlocks.find((u) => u.whole && u.trait === f.name)?.level : undefined;
    g.items.push({ name: picks.length ? `${f.name} (${picks.join(', ')})` : f.name, level: f.level ?? startsAt, blocks });
  }

  // Weapon mastery properties of the weapons you carry (2024)
  const masteries = carriedMasteries(sheet);
  if (masteries.length) featureGroups.push({ title: 'Weapon mastery properties', items: masteries.map((m) => ({ name: `${m.mastery} (${m.weapons.join(', ')})`, blocks: entriesToBlocks(m.entries) })) });

  // What the user wrote about their own items
  const described = sheet.inventory.filter((i) => i.custom?.text);
  if (described.length) {
    const blocks = (i: (typeof described)[number]): Block[] => [
      ...(customLine(i) ? [{ runs: [{ t: customLine(i), i: true }] }] : []),
      ...i.custom!.text!.split(/\n+/).map((t) => ({ runs: [{ t }] })),
    ];
    featureGroups.push({ title: 'Custom items', items: described.map((i) => ({ name: i.name, blocks: blocks(i) })) });
  }

  // Spells from every caster class plus always-prepared / innate spells
  const rows: { s: Any; from: string }[] = [];
  for (const sc of sheet.spellcasting) {
    sc.cantrips.forEach((s) => !rows.some((r) => refOf(r.s) === refOf(s)) && rows.push({ s, from: sc.name }));
    sc.spells.forEach((s) => !rows.some((r) => refOf(r.s) === refOf(s)) && rows.push({ s, from: sc.name }));
  }
  for (const a of sheet.alwaysSpells) if (!rows.some((r) => refOf(r.s) === refOf(a.spell))) rows.push({ s: a.spell, from: a.from.replace(/^[^;]+;\s*/, '') });
  const byLevel = new Map<number, RefSpell[]>();
  for (const { s, from } of rows) {
    const item: RefSpell = {
      name: s.name,
      level: s.level,
      school: SCHOOL[s.school] ?? s.school,
      from,
      castingTime: spellTime(s),
      range: spellRange(s),
      duration: spellDuration(s),
      components: spellComponents(s),
      concentration: (s.duration ?? []).some((d: Any) => d.concentration),
      ritual: !!s.meta?.ritual,
      source: s.source,
      page: s.page,
      blocks: [...entriesToBlocks(s.entries ?? []), ...entriesToBlocks(s.entriesHigherLevel ?? [])],
    };
    byLevel.set(s.level, [...(byLevel.get(s.level) ?? []), item]);
  }
  const spellLevels = [...byLevel.keys()]
    .sort((a, b) => a - b)
    .map((level) => ({
      level,
      slots: level > 0 ? sheet.slots[level - 1] ?? 0 : 0,
      pact: sheet.pact && sheet.pact.level === level ? sheet.pact.count : undefined,
      items: byLevel.get(level)!.sort((a, b) => a.name.localeCompare(b.name)),
    }));

  const sc = sheet.spellcasting;
  return {
    featureGroups,
    spellcasting: sc.length
      ? {
          className: sc.map((c) => c.name).join(' / '),
          ability: sc.map((c) => c.ability.toUpperCase()).join(' / '),
          dc: sc.map((c) => String(c.dc)).join(' / '),
          attack: sc.map((c) => (c.attack >= 0 ? `+${c.attack}` : String(c.attack))).join(' / '),
        }
      : spellLevels.length
        ? { className: 'Innate', ability: '', dc: '', attack: '' }
        : undefined,
    spellLevels,
  };
}
