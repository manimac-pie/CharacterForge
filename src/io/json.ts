/* eslint-disable @typescript-eslint/no-explicit-any */
import { cleanCustom } from '../data/customItem';
import { APP_ID, type Character, SCHEMA_VERSION, emptyDetails, newCharacter } from '../model/character';
import { defaultSettings } from '../model/settings';
import type { Sheet } from '../rules/derive';

export function fileBaseName(c: Character): string {
  const n = c.details.name.trim() || 'character';
  return n.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'character';
}

/** Read-only summary included in exports so the JSON is easy to read. Ignored on import. */
export function derivedSnapshot(s: Sheet) {
  return {
    note: 'Read-only summary. Character Forge recalculates everything from the choices above when you upload this file.',
    classes: s.classLine,
    species: s.speciesLine,
    background: s.backgroundLine,
    level: s.totalLevel,
    abilities: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.score])),
    hp: s.hpMax,
    ac: s.ac,
    proficiencyBonus: s.profBonus,
    skills: s.skills.filter((x) => x.prof).map((x) => `${x.name} ${x.value >= 0 ? '+' : ''}${x.value}`),
    feats: s.feats.map((f) => f.name),
    spells: s.spellcasting.map((c) => ({ class: c.name, cantrips: c.cantrips.map((x) => x.name), spells: c.spells.map((x) => x.name) })),
  };
}

export function characterToJson(c: Character, s?: Sheet): string {
  const out: any = { ...c };
  if (s) out.derived = derivedSnapshot(s);
  return JSON.stringify(out, null, 2);
}

export function downloadBlob(data: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export class ImportError extends Error {}

/** Validates and migrates a parsed character object. */
export function parseCharacter(raw: any): Character {
  if (!raw || typeof raw !== 'object') throw new ImportError('The file does not contain a character.');
  if (raw.app !== APP_ID) throw new ImportError('This file was not made by Character Forge.');
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > SCHEMA_VERSION) {
    throw new ImportError('This file was made by a newer version of Character Forge. Please reload the page and try again.');
  }
  const settings = { ...defaultSettings(raw.settings?.edition === '2014' ? '2014' : '2024'), ...(raw.settings ?? {}) };
  // Older files allowed several ability score methods; keep the one the character actually used.
  const METHODS = ['pointbuy', 'standard', 'roll', 'manual'];
  if (!METHODS.includes(settings.abilityMethod)) settings.abilityMethod = METHODS.includes(raw.abilities?.method) ? raw.abilities.method : (raw.settings?.abilityMethods?.find((m: unknown) => METHODS.includes(m as string)) ?? 'pointbuy');
  delete (settings as { abilityMethods?: unknown }).abilityMethods;
  if (!['average', 'roll', 'max', 'manual'].includes(settings.hpMethod)) settings.hpMethod = 'average';
  delete (settings as { multiclass?: unknown }).multiclass; // was a setting; now always on
  settings.homebrew = Array.isArray(settings.homebrew) ? settings.homebrew.filter((x: unknown) => typeof x === 'string') : [];
  const base = newCharacter(settings);
  const c: Character = {
    ...base,
    species: str(raw.species),
    speciesVariant: str(raw.speciesVariant),
    background: str(raw.background),
    classes: Array.isArray(raw.classes) ? raw.classes.filter((x: any) => typeof x?.ref === 'string').map((x: any) => ({ ref: x.ref, subclass: str(x.subclass) })) : [],
    levels: Array.isArray(raw.levels) ? raw.levels.filter((x: any) => typeof x?.cls === 'string').slice(0, 20).map((x: any) => ({ cls: x.cls, hp: typeof x.hp === 'number' ? x.hp : undefined })) : [],
    abilities: {
      method: settings.abilityMethod,
      base: { ...base.abilities.base, ...(raw.abilities?.base ?? {}) },
      rolls: Array.isArray(raw.abilities?.rolls) ? raw.abilities.rolls : undefined,
    },
    choices: sanitizeChoices(raw.choices),
    equipment: {
      extra: Array.isArray(raw.equipment?.extra) ? raw.equipment.extra.filter((i: any) => typeof i?.name === 'string').map((i: any) => ({ name: i.name, ref: str(i.ref), qty: Number(i.qty) || 1, custom: str(i.ref) ? undefined : cleanCustom(i.custom) })) : [],
      coins: { ...base.equipment.coins, ...(raw.equipment?.coins ?? {}) },
    },
    details: { ...emptyDetails(), ...(raw.details ?? {}) },
  };
  // Make sure every class with levels is in the class list
  for (const l of c.levels) if (!c.classes.some((p) => p.ref === l.cls)) c.classes.push({ ref: l.cls });
  return c;
}

function str(v: any): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

function sanitizeChoices(raw: any): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.map(String);
  // Scholar's skill used to be saved as its place in the list.
  for (const k of Object.keys(out)) {
    const m = /^(cls:Wizard\|.*Scholar.*:fd:expertise):alt$/.exec(k);
    if (!m) continue;
    const skill = ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'][Number(out[k][0] ?? NaN)];
    if (skill) out[`${m[1]}:expertise:0`] ??= [skill];
    delete out[k];
  }
  return out;
}

export function importJsonText(text: string): Character {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ImportError('That file is not valid JSON.');
  }
  return parseCharacter(raw);
}
