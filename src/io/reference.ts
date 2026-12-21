/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Reference content for the extra PDF pages: every feature/trait/feat and
 * every spell with its full book text, converted from 5etools entries into simple styled blocks.
 */
import { customLine } from '../data/customItem';
import { stripTags } from '../data/tags';
import { type Any, refOf } from '../data/util';
import type { Sheet } from '../rules/derive';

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
  for (const f of sheet.features) {
    const title = groupOf(f.source);
    let g = featureGroups.find((x) => x.title === title);
    if (!g) featureGroups.push((g = { title, items: [] }));
    // A species trait that starts later (Large Form) is labelled with the level it starts at.
    const startsAt = f.source === 'Species' ? sheet.speciesUnlocks.find((u) => u.whole && u.trait === f.name)?.level : undefined;
    if (!g.items.some((x) => x.name === f.name)) g.items.push({ name: f.name, level: f.level ?? startsAt, blocks: entriesToBlocks(f.entries ?? []) });
  }

  // Weapon mastery properties for the chosen weapons (2024)
  if (sheet.masteries.length) {
    const seen = new Set<string>();
    const items: RefFeature[] = [];
    for (const m of sheet.masteries) {
      const weapons = sheet.masteries.filter((x) => x.mastery === m.mastery).map((x) => x.weaponName);
      if (seen.has(m.mastery)) continue;
      seen.add(m.mastery);
      items.push({ name: `${m.mastery} (${weapons.join(', ')})`, blocks: entriesToBlocks(m.entries) });
    }
    featureGroups.push({ title: 'Weapon mastery properties', items });
  }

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
