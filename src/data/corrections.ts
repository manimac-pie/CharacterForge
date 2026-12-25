/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Slips in the data files, where their structured fields disagree with the book's own text (which wins).
 * Applied once, right after loading.
 */
import { type Any, clone } from './util';

/** Changes made to a race before its versions are expanded. */
export function correctRace(r: Any): Any {
  // "You have Darkvision with a range of 60 feet": no legacy changes it.
  if (r.name === 'Tiefling' && r.source === 'XPHB') return { ...r, _versions: r._versions?.map((v: Any) => without(v, 'darkvision')) };
  // Only Shadowmoor kithkin have Darkvision; "Lorwyn: You do not gain any additional traits."
  if (r.name === 'Kithkin' && r.source === 'LFL') return without(r, 'darkvision');
  return r;
}

/** "Variant Feature (Choose 1)" (SCAG half-elves): the data grants every one of its options. The trait asks for one instead (rules/featureEffects.ts). */
export function correctSubrace(s: Any): Any {
  if (!(s.entries ?? []).some((e: any) => /^variant feature \(choose 1\)$/i.test(e?.name ?? ''))) return s;
  const { weaponProficiencies: _w, additionalSpells: _s, ...rest } = s;
  return { ...rest, skillProficiencies: null, overwrite: { ...s.overwrite, skillProficiencies: true } };
}

export function correctBackground(b: Any): Any {
  // "Feat: Magic Initiate (Wizard)"
  if (b.name === 'Genie Touched' && b.source === 'FRHoF' && !b.feats) return { ...b, feats: [{ 'magic initiate; wizard|xphb': true }] };
  // "Languages and Tool Proficiencies: Two of your choice", in any mix.
  if (b.name === 'Custom Background' && b.source === 'PHB') return { ...without(b, 'languageProficiencies'), skillToolLanguageProficiencies: [{ choose: [{ from: ['anyTool', 'anyLanguage'], count: 2 }] }] };
  return b;
}

/** Rune Shaper (BGG): "You know a number of runes equal to half your proficiency bonus (rounded down), chosen from the Rune Spells table"; the data has them all. */
export function correctFeat(f: Any): Any {
  if (f.name !== 'Rune Shaper' || f.source !== 'BGG') return f;
  const [always, ...runes]: string[] = f.additionalSpells?.[0]?.innate?._?.daily?.['1e'] ?? [];
  if (!runes.length) return f;
  return { ...f, additionalSpells: [{ ability: { choose: ['int', 'wis', 'cha'] }, innate: { _: { daily: { '1e': [always, { choose: { from: runes }, halfProf: true, what: 'rune spell' }] } } } }] };
}

export function correctSubclass(s: Any): Any {
  // Its cantrip comes with the god chosen for Dread Allegiance (rules/featureEffects.ts).
  if (s.shortName === 'Scion of the Three' && s.source === 'FRHoF') return without(s, 'additionalSpells');
  return s;
}

function without(o: Any, key: string): Any {
  const out = clone(o);
  delete out[key];
  return out;
}
