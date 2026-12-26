/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Species traits that only kick in at a later character level (Tiefling legacy spells at 3 and 5,
 * Aasimar's Celestial Revelation at 3, Goliath's Large Form at 5…), so the level they unlock at can show them.
 */
import { stripTags } from '../data/tags';
import type { Any } from '../data/util';
import type { DataView } from '../data/view';
import type { Character } from '../model/character';
import { resolveSpecies } from './analyze';
import { resolveSpell } from './spellcasting';

export interface UnlockSpell {
  /** A {@spell Name|Source} tag, so the name opens the spell's book text. */
  tag: string;
  /** How it's cast, from the data: "once per Long Rest without a spell slot", "always prepared"… Empty when the data doesn't say. */
  how: string;
}

export interface SpeciesUnlock {
  /** Character level it unlocks at. */
  level: number;
  /** The trait it comes from ("Fiendish Legacy"). */
  trait: string;
  /** The trait's full book text. */
  entries: any[];
  spells: UnlockSpell[];
  /** The book's own sentence about this level, when the trait has one. */
  sentence?: string;
  /** The whole trait starts at this level (its text opens with it: Large Form, Celestial Revelation), rather than adding to it. */
  whole?: boolean;
}

const perRest = (kind: string, n: string) => {
  const times = parseInt(n, 10) || 1;
  const t = times === 1 ? 'once' : times === 2 ? 'twice' : `${times} times`;
  return kind === 'rest' ? `${t} per Short or Long Rest` : `${t} per Long Rest`;
};

/** Spells listed under one character level of an additionalSpells block (choices are left to the Spells step). */
function spellsAt(node: any, type: 'innate' | 'known' | 'prepared', how: string | undefined, out: { ref: string; how: string }[]) {
  if (node == null) return;
  if (typeof node === 'string') {
    const base = type === 'known' ? 'known' : type === 'prepared' ? 'always prepared' : '';
    out.push({ ref: node.split('#')[0], how: how ? (type === 'innate' ? `${how} without a spell slot` : how) : base });
  } else if (Array.isArray(node)) node.forEach((n) => spellsAt(n, type, how, out));
  else if (typeof node === 'object') {
    if (node.choose !== undefined || node.all !== undefined) return;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'daily' || k === 'rest') for (const [n, list] of Object.entries(v as Any)) spellsAt(list, type, perRest(k, n), out);
      else if (k === 'will') spellsAt(v, type, 'at will', out);
      else if (k === 'ritual') spellsAt(v, type, 'as a ritual', out);
      else if (k !== 'resource') spellsAt(v, type, how, out);
    }
  }
}

const flat = (e: any): string => stripTags(JSON.stringify(e.entries ?? [])).replace(/\\"/g, '"');
const LEVEL_RE = /\b(?:character levels? |reach(?:es|ing)? (?:character )?level |(?:at|reach|reaching|starting at|once you reach) )(\d+)(?:st|nd|rd|th)?(?: level)?\b/gi;

/** A trait's text, sentence by sentence. */
function sentencesOf(e: any): string[] {
  const text = (function walk(n: any): string[] {
    if (typeof n === 'string') return [stripTags(n)];
    if (Array.isArray(n)) return n.flatMap(walk);
    if (n && typeof n === 'object') return [...walk(n.entries ?? []), ...walk(n.items ?? [])];
    return [];
  })(e.entries ?? []).join(' ');
  return text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
}

/** Sentences of a trait's text that name a later level, by level. */
function levelSentences(e: any): Map<number, string> {
  const out = new Map<number, string>();
  for (const sentence of sentencesOf(e)) {
    const levels: number[] = [];
    for (const m of sentence.matchAll(LEVEL_RE)) if (/level/i.test(m[0])) levels.push(Number(m[1]));
    if (!levels.length) continue;
    // The rest of a list in the same sentence: "…at 5th level (2d10), 11th level (3d10), and 17th level" or "levels 5 (2d10), 11 (3d10), and 17 (4d10)".
    for (const m of sentence.matchAll(/\b(\d+)(?:st|nd|rd|th) level\b|\b(\d+) \(\d+d\d+\)/g)) levels.push(Number(m[1] ?? m[2]));
    for (const n of levels) if (n >= 2 && n <= 20 && !out.has(n)) out.set(n, sentence);
  }
  return out;
}

export function speciesUnlocks(view: DataView, char: Character): SpeciesUnlock[] {
  const { species, needsVariant } = resolveSpecies(view, char);
  if (!species || needsVariant) return [];
  const traits: any[] = (species.entries ?? []).filter((e: any) => e && typeof e === 'object' && e.name);
  // The trait that links the spell ({@spell darkness}); plain wording only as a fallback, and only in traits about spells
  // (so Darkness isn't filed under Darkvision's "…darkness, only shades of gray").
  const traitFor = (spellName: string) => {
    const n = spellName.toLowerCase();
    return (
      traits.find((t) => JSON.stringify(t.entries ?? []).toLowerCase().includes(`{@spell ${n}`)) ??
      traits.find((t) => {
        const text = flat(t).toLowerCase();
        return text.includes(n) && /\bspells?\b/.test(text);
      })
    );
  };
  const out: SpeciesUnlock[] = [];
  const add = (level: number, trait: any, spell?: UnlockSpell, sentence?: string) => {
    const name = trait?.name ?? species.name;
    let u = out.find((x) => x.level === level && x.trait === name);
    if (!u) {
      const said = sentence ?? (trait ? levelSentences(trait).get(level) : undefined);
      const whole = !!trait && !spell && !!said && sentencesOf(trait)[0] === said && levelSentences(trait).size === 1;
      out.push((u = { level, trait: name, entries: trait?.entries ?? [], spells: [], sentence: said, whole }));
    }
    if (spell && !u.spells.some((s) => s.tag === spell.tag)) u.spells.push(spell);
  };

  // Spells: the block picked on the species page (Tiefling legacy, Elf lineage…), or the only one.
  const blocks: any[] = Array.isArray(species.additionalSpells) ? species.additionalSpells : [];
  const block = blocks.length > 1 ? blocks[Number(char.choices['species:spells:alt']?.[0])] : blocks[0];
  if (block) {
    for (const type of ['innate', 'known', 'prepared'] as const) {
      for (const [lvlKey, val] of Object.entries((block[type] ?? {}) as Any)) {
        const level = Number(lvlKey.replace(/\D/g, ''));
        if (!(level > 1)) continue;
        const items: { ref: string; how: string }[] = [];
        spellsAt(val, type, undefined, items);
        for (const it of items) {
          const sp = resolveSpell(view, it.ref);
          if (sp) add(level, traitFor(sp.name), { tag: `{@spell ${sp.name}|${sp.source}}`, how: it.how });
        }
      }
    }
  }

  // Other traits: found by their own wording ("When you reach character level 3, …").
  for (const t of traits) {
    for (const [level, sentence] of levelSentences(t)) {
      if (out.some((u) => u.level === level && u.trait === t.name)) continue;
      add(level, t, undefined, sentence);
    }
  }
  return out.sort((a, b) => a.level - b.level);
}

/** What the exported sheets say about species traits that unlock later, for a character of this level. */
export interface SpeciesSheetNotes {
  /** Traits the character doesn't have yet, by the level they start at. */
  locked: Map<string, number>;
  /** Traits whose later spells are listed instead ("Fiendish Legacy (Infernal)"). */
  spellTraits: Set<string>;
  /** One short line per such trait: "Fiendish Legacy (Infernal): Hellish Rebuke (once per Long Rest without a spell slot); Darkness from level 5". */
  spellLines: { trait: string; text: string }[];
  /** Spells the character can already cast for free, and the rest that brings them back. */
  restSpells: { name: string; rest: 'Long' | 'Short or Long' }[];
}

export function speciesSheetNotes(unlocks: SpeciesUnlock[], totalLevel: number): SpeciesSheetNotes {
  const locked = new Map<string, number>();
  for (const u of unlocks) if (u.whole && u.level > totalLevel && !locked.has(u.trait)) locked.set(u.trait, u.level);
  const spellTraits = new Set(unlocks.filter((u) => u.spells.length).map((u) => u.trait));
  const spellLines: SpeciesSheetNotes['spellLines'] = [];
  const restSpells: SpeciesSheetNotes['restSpells'] = [];
  for (const trait of spellTraits) {
    const mine = unlocks.filter((u) => u.trait === trait && u.spells.length);
    const now = mine.filter((u) => u.level <= totalLevel).flatMap((u) => u.spells);
    const later = mine.filter((u) => u.level > totalLevel);
    const name = (tag: string) => stripTags(tag);
    const parts: string[] = [];
    if (now.length) {
      const hows = [...new Set(now.map((s) => s.how))];
      parts.push(
        hows.length === 1 && now.length > 1
          ? `${now.map((s) => name(s.tag)).join(', ')} (${hows[0] ? `each ${hows[0]}` : ''})`.replace(' ()', '')
          : now.map((s) => (s.how ? `${name(s.tag)} (${s.how})` : name(s.tag))).join(', '),
      );
    }
    for (const u of later) parts.push(`${u.spells.map((s) => name(s.tag)).join(', ')} from level ${u.level}`);
    spellLines.push({ trait, text: parts.join('; ') });
    for (const s of now) {
      if (/per Short or Long Rest/.test(s.how)) restSpells.push({ name: name(s.tag), rest: 'Short or Long' });
      else if (/per Long Rest/.test(s.how)) restSpells.push({ name: name(s.tag), rest: 'Long' });
    }
  }
  return { locked, spellTraits, spellLines, restSpells };
}

/** A species trait's name on a sheet: "Large Form (level 5)" until the character gets it. */
export const traitLabel = (name: string, notes: SpeciesSheetNotes) => (notes.locked.has(name) ? `${name} (level ${notes.locked.get(name)})` : name);

/** Feature names for a short list, each once, with its picks behind it: "Wild Shape (Rat, Wolf)". */
export function shortNames(names: string[]): string[] {
  const picks = new Map([...new Set(names)].map((n) => [n, [] as string[]]));
  for (const n of [...picks.keys()]) {
    const at = n.indexOf(': ');
    const of = at > 0 ? picks.get(n.slice(0, at)) : undefined;
    if (!of) continue;
    of.push(n.slice(at + 2));
    picks.delete(n);
  }
  return [...picks].map(([n, of]) => (of.length ? `${n} (${of.join(', ')})` : n));
}
