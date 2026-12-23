/* eslint-disable @typescript-eslint/no-explicit-any */
import { cleanCustom } from '../data/customItem';
import { isUploadedBrew } from '../data/loader';
import { ABILITIES } from '../data/util';
import { APP_ID, type Character, type Details, SCHEMA_VERSION, emptyDetails, newCharacter } from '../model/character';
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
  // Files can be edited by hand, so every value is checked for its type; anything unusable falls back to the default.
  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const edition = rawSettings.edition === '2014' ? '2014' : '2024';
  const defaults = defaultSettings(edition);
  const settings = { ...defaults, ...rawSettings, edition };
  settings.sources = strings(rawSettings.sources) ?? defaults.sources;
  for (const k of ['feats', 'customOrigin'] as const) if (typeof settings[k] !== 'boolean') settings[k] = defaults[k];
  for (const k of ['dataUrl', 'imageUrl'] as const) settings[k] = str(settings[k]) ?? defaults[k];
  if (settings.startingGear !== 'gold') settings.startingGear = 'equipment';
  // Older files allowed several ability score methods; keep the one the character actually used.
  const METHODS = ['pointbuy', 'standard', 'roll', 'manual'];
  if (!METHODS.includes(settings.abilityMethod)) settings.abilityMethod = METHODS.includes(raw.abilities?.method) ? raw.abilities.method : (raw.settings?.abilityMethods?.find((m: unknown) => METHODS.includes(m as string)) ?? 'pointbuy');
  delete (settings as { abilityMethods?: unknown }).abilityMethods;
  if (!['average', 'roll', 'max', 'manual'].includes(settings.hpMethod)) settings.hpMethod = 'average';
  delete (settings as { multiclass?: unknown }).multiclass; // was a setting; now always on
  settings.homebrew = strings(settings.homebrew) ?? [];
  // Uploaded homebrew: only the contents of files still in the list.
  const files = Object.entries(rawSettings.homebrewFiles && typeof rawSettings.homebrewFiles === 'object' ? rawSettings.homebrewFiles : {}).filter(
    ([k, v]) => isUploadedBrew(k) && settings.homebrew.includes(k) && v && typeof v === 'object',
  );
  if (files.length) settings.homebrewFiles = Object.fromEntries(files);
  else delete settings.homebrewFiles;
  const base = newCharacter(settings);
  const c: Character = {
    ...base,
    species: str(raw.species),
    speciesVariant: str(raw.speciesVariant),
    background: str(raw.background),
    classes: Array.isArray(raw.classes) ? raw.classes.filter((x: any) => typeof x?.ref === 'string').map((x: any) => ({ ref: x.ref, subclass: str(x.subclass) })) : [],
    levels: Array.isArray(raw.levels) ? raw.levels.filter((x: any) => typeof x?.cls === 'string').slice(0, 20).map((x: any) => ({ cls: x.cls, hp: num(x.hp) })) : [],
    abilities: {
      method: settings.abilityMethod,
      base: Object.fromEntries(ABILITIES.map((ab) => [ab, num(raw.abilities?.base?.[ab]) ?? base.abilities.base[ab]])) as Character['abilities']['base'],
      rolls: Array.isArray(raw.abilities?.rolls) && raw.abilities.rolls.every((x: unknown) => num(x) !== undefined) ? raw.abilities.rolls.map(num) : undefined,
    },
    choices: sanitizeChoices(raw.choices),
    equipment: {
      extra: Array.isArray(raw.equipment?.extra) ? raw.equipment.extra.filter((i: any) => typeof i?.name === 'string').map((i: any) => ({ name: i.name, ref: str(i.ref), qty: Number(i.qty) || 1, custom: str(i.ref) ? undefined : cleanCustom(i.custom) })) : [],
      coins: Object.fromEntries(Object.entries(base.equipment.coins).map(([k, v]) => [k, num(raw.equipment?.coins?.[k]) ?? v])) as Character['equipment']['coins'],
    },
    details: cleanDetails(raw.details),
  };
  // Make sure every class with levels is in the class list
  for (const l of c.levels) if (!c.classes.some((p) => p.ref === l.cls)) c.classes.push({ ref: l.cls });
  return c;
}

function str(v: any): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

/** A whole number, also from text ("15"), so hand-edited files don't end up adding strings together. */
function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

function strings(v: unknown): string[] | undefined {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
}

/** Only the known text fields; the portrait must be an image the app made (a data URL), never a link elsewhere. */
function cleanDetails(raw: any): Details {
  const out = emptyDetails();
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(out) as (keyof Details)[]) if (typeof raw[k] === 'string') out[k] = raw[k];
  if (typeof raw.portrait === 'string' && raw.portrait.startsWith('data:image/')) out.portrait = raw.portrait;
  return out;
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
