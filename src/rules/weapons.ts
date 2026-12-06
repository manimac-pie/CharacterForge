import type { Any } from '../data/util';

/** Weapon property names → 5etools property codes. */
const PROPERTY_CODES: Record<string, string> = {
  ammunition: 'A',
  finesse: 'F',
  heavy: 'H',
  light: 'L',
  loading: 'LD',
  reach: 'R',
  special: 'S',
  thrown: 'T',
  'two-handed': '2H',
  versatile: 'V',
};

/** The property codes on a weapon ("F|XPHB" → "F"). */
const weaponProps = (w: Any): string[] => (w.property ?? []).map((p: Any) => String(typeof p === 'string' ? p : p?.uid ?? '').split('|')[0].toUpperCase());

/**
 * "martial weapons that have the finesse or light property" (2024 Rogue, Bard…)
 * → { category: 'martial', props: ['F', 'L'] }.
 */
function propertyRule(prof: string): { category: string; props: string[] } | undefined {
  const m = /^(simple|martial)(?: weapons?)? (?:that have|with) the (.+?) propert(?:y|ies)$/.exec(prof.trim());
  if (!m) return undefined;
  const props = m[2]
    .split(/\s*(?:,|\bor\b|\band\b)\s*/)
    .map((x) => PROPERTY_CODES[x.trim()])
    .filter(Boolean);
  return props.length ? { category: m[1], props } : undefined;
}

/** Is the character proficient with this weapon, given their (lower-case) weapon proficiency strings? */
export function isWeaponProficient(weapons: Set<string>, w: Any): boolean {
  const name = String(w.name ?? '').toLowerCase();
  const cat = String(w.weaponCategory ?? '').toLowerCase();
  if (weapons.has(cat) || weapons.has(name) || weapons.has(`${name}s`)) return true;
  for (const p of weapons) {
    if (name && p.startsWith(name)) return true;
    const rule = propertyRule(p);
    if (rule && rule.category === cat) {
      const have = weaponProps(w);
      if (rule.props.some((c) => have.includes(c))) return true;
    }
  }
  return false;
}

/** Display text for a weapon proficiency string. */
export function weaponProfLabel(prof: string): string | undefined {
  if (prof === 'simple' || prof === 'martial') return `${prof[0].toUpperCase()}${prof.slice(1)} weapons`;
  const rule = propertyRule(prof);
  if (!rule) return undefined;
  const m = /the (.+?) propert/.exec(prof)!;
  const names = m[1].replace(/\b(?!or\b|and\b)[a-z]/g, (c) => c.toUpperCase());
  return `${rule.category === 'simple' ? 'Simple' : 'Martial'} weapons with the ${names} property`;
}
