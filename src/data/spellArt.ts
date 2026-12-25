/**
 * Pictures for spells. A spell the books picture shows that; the others share a painting for their school of magic.
 * Paths are in the 5etools image repository, without "spells/" and ".webp"; the number is how far down (%) the picture's subject is.
 */
import type { Any } from './util';

type Painting = [path: string, y: number];

export interface School {
  name: string;
  /** Name in icons.svg. */
  icon: string;
  color: string;
  art: Painting;
}

export const SCHOOLS: Record<string, School> = {
  A: { name: 'Abjuration', icon: 'shield-echoes', color: '#24538c', art: ["FRHoF/Alustriel's Mooncloak", 30] },
  C: { name: 'Conjuration', icon: 'portal', color: '#8d5d10', art: ['XPHB/Gate', 34] },
  D: { name: 'Divination', icon: 'third-eye', color: '#1b6b66', art: ['XPHB/Scrying', 26] },
  E: { name: 'Enchantment', icon: 'hearts', color: '#8e2b58', art: ["XPHB/Yolande's Regal Presence", 6] },
  V: { name: 'Evocation', icon: 'fire-ray', color: '#a2331a', art: ['XPHB/Fireball', 30] },
  I: { name: 'Illusion', icon: 'domino-mask', color: '#5a3d8a', art: ['AU/Illusory Dragon', 30] },
  N: { name: 'Necromancy', icon: 'skull-crossed-bones', color: '#40503f', art: ['XPHB/Raise Dead', 14] },
  T: { name: 'Transmutation', icon: 'magic-swirl', color: '#566b1c', art: ['XPHB/Shapechange', 38] },
};

/** Which book pictures which spell, and how far down its subject is where the middle won't do. */
const PICTURED: Record<string, string[]> = {
  XPHB: [
    'Animate Objects', 'Armor of Agathys:30', 'Arms of Hadar:30', "Bigby's Hand", 'Chromatic Orb:25', 'Cone of Cold', 'Control Weather:25', 'Daylight:30', 'Dispel Evil and Good:30',
    'Divine Smite', 'Druidcraft:45', 'Entangle', "Evard's Black Tentacles:30", 'Find Familiar', 'Fireball:30', 'Gate:34', 'Guardian of Faith:35', "Heroes' Feast:30", 'Hunger of Hadar:35', 'Ice Knife',
    "Jallarzi's Storm of Radiance", 'Lesser Restoration:26', 'Mage Armor', 'Magic Missile', "Melf's Acid Arrow:30", "Mordenkainen's Magnificent Mansion:25", 'Phantom Steed', 'Programmed Illusion', 'Raise Dead:14',
    'Scrying:26', 'Shapechange:38', 'Silent Image', 'Speak with Animals', 'Spiritual Weapon', 'Summon Aberration', 'Summon Celestial', 'Summon Construct', 'Summon Dragon', 'Summon Fey:30', 'Summon Fiend',
    'Summon Undead', "Tasha's Bubbling Cauldron:30", "Tenser's Floating Disk:35", 'Transport via Plants', 'Tree Stride', 'Vicious Mockery', 'Vitriolic Sphere:30', 'Water Breathing:12', 'Water Walk:12', 'Witch Bolt:30',
    "Yolande's Regal Presence:6",
  ],
  FRHoF: ["Alustriel's Mooncloak:30", 'Blade of Disaster:30', "Elminster's Effulgent Spheres:30"],
  AU: ['Dueling Ground:30'],
  PHB: ['Cloudkill:45', 'Dimension Door:30', 'Prismatic Spray:45', 'Web:45'],
  TCE: ['Intellect Fortress:35', 'Mind Sliver:30', 'Summon Shadowspawn:30', "Tasha's Mind Whip:25"],
  XGE: ['Control Flames:35', 'Danse Macabre:45', 'Erupting Earth:30', 'Find Greater Steed:35', 'Infernal Calling:30', 'Mighty Fortress:45', 'Shadow Blade', 'Storm Sphere', 'Whirlwind'],
};
const BY_NAME = new Map<string, Painting>(
  Object.entries(PICTURED).flatMap(([src, names]) =>
    names.map((n): [string, Painting] => {
      const [name, y = '40'] = n.split(':');
      return [name.toLowerCase(), [`${src}/${name}`, Number(y)]];
    }),
  ),
);

/** A spell's school (homebrew may have its own) and its picture. */
export function spellLook(spell: Any): { school: School; path: string; y: number } {
  const school = SCHOOLS[spell.school ?? ''] ?? { name: '', icon: 'spell-book', color: '#6b2a24', art: SCHOOLS.V.art };
  const [path, y] = BY_NAME.get(String(spell.name).toLowerCase()) ?? school.art;
  return { school, path: `spells/${path}.webp`, y };
}
