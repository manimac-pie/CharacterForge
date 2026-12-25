/** What goes on the pocket sheet, whichever design it's in. */
import { type Any, refOf } from '../../data/util';
import type { Sheet } from '../../rules/derive';
import { traitLabel } from '../../rules/speciesUnlocks';
import { type Run, blocksText, entriesToBlocks } from '../reference';

export interface SpellLine {
  name: string;
  prepared: boolean;
  concentration: boolean;
  ritual: boolean;
}

/** Every spell on the sheet by level, marked prepared or not. */
export function spellLines(sheet: Sheet): Map<number, SpellLine[]> {
  const out = new Map<number, SpellLine[]>();
  const add = (s: Any, prepared: boolean) => {
    const list = out.get(s.level) ?? [];
    const have = list.find((x) => x.name === s.name);
    if (have) have.prepared ||= prepared;
    else list.push({ name: s.name, prepared, concentration: (s.duration ?? []).some((d: Any) => d.concentration), ritual: !!s.meta?.ritual });
    out.set(s.level, list);
  };
  for (const c of sheet.spellcasting) {
    c.cantrips.forEach((s) => add(s, true));
    c.spells.forEach((s) => add(s, c.prepared.has(refOf(s))));
  }
  for (const a of sheet.alwaysSpells) add(a.spell, true);
  for (const l of out.values()) l.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** The attacks to print. A plain punch, which everyone has, gives way when there are more than fit at full size. */
export function attackRows(sheet: Sheet, room: number): Sheet['attacks'] {
  if (sheet.attacks.length <= room) return sheet.attacks;
  return sheet.attacks.filter((a) => !(a.unarmed && a.name === 'Unarmed Strike' && !/\dd\d/.test(a.damage)));
}

export const labelRun = (label: string, text: string): Run[] => [{ t: `${label}: `, b: true }, { t: text }];

export function featureBlocks(sheet: Sheet): { main: Run[][]; more: Run[][] } {
  const main: Run[][] = [];
  const senses = [sheet.size, sheet.darkvision ? `Darkvision ${sheet.darkvision} ft` : '', ...sheet.senses].filter(Boolean);
  if (senses.length) main.push(labelRun('Size & senses', senses.join(', ')));
  const groups = new Map<string, string[]>();
  for (const f of sheet.features) {
    if (f.source === 'Feat') continue;
    const key = f.source.replace(/ \d+$/, '').replace(/:.*$/, '');
    const names = groups.get(key) ?? [];
    const name = f.source === 'Species' ? traitLabel(f.name, sheet.speciesNotes) : f.name;
    if (!names.includes(name)) names.push(name);
    groups.set(key, names);
  }
  for (const [k, names] of groups) {
    main.push(labelRun(k, names.join(', ')));
    if (k === 'Species') for (const l of sheet.speciesNotes.spellLines) main.push(labelRun(l.trait, l.text));
  }
  const more: Run[][] = [];
  if (sheet.feats.length) more.push(labelRun('Feats', [...new Set(sheet.feats.map((f) => f.name))].join(', ')));
  if (sheet.masteries.length) more.push(labelRun('Weapon Mastery', sheet.masteries.map((m) => `${m.weaponName} (${m.mastery})`).join(', ')));
  if (sheet.defenses.resist.length) more.push(labelRun('Resistances', sheet.defenses.resist.join(', ')));
  if (sheet.defenses.immune.length) more.push(labelRun('Immunities', sheet.defenses.immune.join(', ')));
  if (sheet.defenses.conditionImmune.length) more.push(labelRun('Condition immunities', sheet.defenses.conditionImmune.join(', ')));
  return { main, more };
}

/** Booklet features and spells by what they take to use, read from their book text. */
export function turnLists(sheet: Sheet): { action: string[]; bonus: string[]; reaction: string[] } {
  const out = { action: [] as string[], bonus: [] as string[], reaction: [] as string[] };
  const add = (list: string[], name: string) => list.includes(name) || list.push(name);
  for (const f of sheet.features) {
    if (GENERAL.test(f.name) || notYet(sheet, f)) continue;
    const text = blocksText(entriesToBlocks(f.entries ?? []));
    if (/\b(as an action|as a magic action|take (a|the) (magic|utilize) action|use (an|your) action)\b/i.test(text)) add(out.action, f.name);
    if (/\b(as a bonus action|(take|use|using) (a|your) bonus action)\b/i.test(text)) add(out.bonus, f.name);
    if (/\b(as a reaction|(take|use|using) (a|your) reaction)\b/i.test(text)) add(out.reaction, f.name);
  }
  const spell = (s: Any) => {
    const unit = s.time?.[0]?.unit;
    if (unit === 'bonus') add(out.bonus, s.name);
    else if (unit === 'reaction') add(out.reaction, s.name);
  };
  for (const c of sheet.spellcasting) {
    c.cantrips.forEach(spell);
    c.spells.filter((s) => !c.spellbook || !c.prepared.size || c.prepared.has(refOf(s))).forEach(spell);
  }
  sheet.alwaysSpells.forEach((a) => spell(a.spell));
  return out;
}

const GENERAL = /^(spellcasting|pact magic|ability score improvement|.* spells)$/i;

/** A species trait the character doesn't have yet (Large Form before level 5). */
const notYet = (sheet: Sheet, f: { name: string; source: string }) => f.source === 'Species' && sheet.speciesNotes.locked.has(f.name);

/** Features that run out until you rest, and which rest. */
export function limitedUses(sheet: Sheet): { name: string; rest: string }[] {
  const out: { name: string; rest: string }[] = [];
  for (const f of sheet.features) {
    if (GENERAL.test(f.name) || out.some((x) => x.name === f.name) || notYet(sheet, f)) continue;
    // Species traits that hand out spells are listed by spell below ("Hellish Rebuke · Long"), not as the trait.
    if (f.source === 'Species' && sheet.speciesNotes.spellTraits.has(f.name)) continue;
    const text = blocksText(entriesToBlocks(f.entries ?? []));
    if (!/\b(can't (use|do|cast|take)[^.]*again|regain (all|one|your|any|the ability)|expended uses?|until you finish)/i.test(text)) continue;
    const short = /\bshort (rest|or long rest)/i.test(text);
    const long = /\blong rest/i.test(text);
    if (short || long) out.push({ name: f.name, rest: short && long ? 'Short or Long' : short ? 'Short' : 'Long' });
  }
  for (const s of sheet.speciesNotes.restSpells) if (!out.some((x) => x.name === s.name)) out.push(s);
  return out;
}
