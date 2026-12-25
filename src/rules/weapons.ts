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
export const weaponProps = (w: Any): string[] => (w.property ?? []).map((p: Any) => String(typeof p === 'string' ? p : p?.uid ?? '').split('|')[0].toUpperCase());

/**
 * "martial weapons that have the finesse or light property" (2024 Rogue, Bard…)
 * → { category: 'martial', props: ['F', 'L'] }.
 * "melee martial weapons without the two-handed or heavy property" (2024 Bladesinger) → melee, without.
 */
function propertyRule(prof: string): { category: string; props: string[]; melee: boolean; without: boolean } | undefined {
  const m = /^(melee )?(simple|martial)(?: weapons?)? (that have|with|without) the (.+?) propert(?:y|ies)$/.exec(prof.trim());
  if (!m) return undefined;
  const props = m[4]
    .split(/\s*(?:,|\bor\b|\band\b)\s*/)
    .map((x) => PROPERTY_CODES[x.trim()])
    .filter(Boolean);
  return props.length ? { category: m[2], props, melee: !!m[1], without: m[3] === 'without' } : undefined;
}

/** Is the character proficient with this weapon, given their (lower-case) weapon proficiency strings? */
export function isWeaponProficient(weapons: Set<string>, w: Any): boolean {
  const name = String(w.name ?? '').toLowerCase();
  const cat = String(w.weaponCategory ?? '').toLowerCase();
  if (weapons.has(cat) || weapons.has(name) || weapons.has(`${name}s`)) return true;
  for (const p of weapons) {
    if (name && p.startsWith(name)) return true;
    const rule = propertyRule(p);
    if (rule && rule.category === cat && !(rule.melee && String(w.type ?? '').split('|')[0] !== 'M')) {
      const have = weaponProps(w);
      if (rule.props.some((c) => have.includes(c)) !== rule.without) return true;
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
  const kind = rule.category === 'simple' ? 'Simple' : 'Martial';
  return `${rule.melee ? `Melee ${kind}` : kind} weapons ${rule.without ? 'without' : 'with'} the ${names} property`;
}
