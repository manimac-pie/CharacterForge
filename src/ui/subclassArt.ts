import type { DataView } from '../data/view';
import { type Any } from '../data/util';
import { type ArtRef, fluffArt, imageUrl } from './Art';

export interface SubclassPic {
  art: ArtRef;
  /** CSS object-position within the painted part, for pictures without a known face. */
  pos?: string;
  /** Where the face is, in % of the whole picture: it's kept in view whatever the shape of the frame. */
  face?: [number, number];
  /** The part of the picture to stay within, in %: left, top, right, bottom. In a group picture, this one's own place. */
  part?: [number, number, number, number];
  /** Only the class's own picture was available. */
  generic?: boolean;
}

/**
 * Xanathar's Guide shows its subclasses together in one wide picture per class ("Left to Right: Samurai, Cavalier, and
 * Arcane Archer"). This is how wide one figure is, and where each one's face is, in % of the picture.
 */
const XGE_GROUPS: Record<string, { wide: number; faces: Record<string, [number, number]> }> = {
  Barbarian: { wide: 22, faces: { Zealot: [52, 35], 'Storm Herald': [68, 10], 'Ancestral Guardian': [84.5, 17] } },
  Bard: { wide: 22, faces: { Glamour: [46.5, 17], Swords: [67, 17], Whispers: [83, 13] } },
  Fighter: { wide: 17, faces: { Samurai: [55.5, 24], Cavalier: [74, 24], 'Arcane Archer': [91, 21] } },
  Monk: { wide: 19, faces: { 'Drunken Master': [60, 20], Kensei: [74.5, 45], 'Sun Soul': [86.5, 17] } },
  Ranger: { wide: 18, faces: { 'Horizon Walker': [54.5, 11], 'Monster Slayer': [72, 20], 'Gloom Stalker': [87, 32] } },
  Rogue: { wide: 15.5, faces: { Swashbuckler: [56, 13], Mastermind: [68.5, 13], Inquisitive: [78.5, 44], Scout: [89.5, 10] } },
  Sorcerer: { wide: 17, faces: { 'Divine Soul': [61, 11], Storm: [75, 20], Shadow: [90, 14] } },
};

/**
 * Where the face is in each book's subclass pictures, in % from the left and the top. The few whose head touches the edge
 * of the painting, or that aren't painted from edge to edge, have the part to show as well: left, top, right, bottom.
 */
type Face = [number, number] | [number, number, number, number, number, number];
const FACES: Record<string, Record<string, Face>> = {
  AU: {
    'Arcana Domain Cleric': [42, 15, 0, 6, 72, 100],
    'Arcane Archer Fighter': [42, 10, 0, 2, 80, 100],
    'Conjurer Wizard': [54, 33],
    'Enchanter Wizard': [45, 17],
    'Necromancer Wizard': [44, 14],
    'Transmuter Wizard': [63, 33],
    'Vestige Patron Warlock': [59, 30],
    'Warrior of the Mystic Arts Monk': [21, 37],
  },
  EFA: {
    'Alchemist Artificer': [42, 20],
    'Armorer Artificer': [58, 25],
    'Artillerist Artificer': [58, 12],
    'Battle Smith Artificer': [49, 14],
    'Cartographer Artificer': [57, 37],
  },
  FRHoF: {
    'Banneret Fighter': [44, 30],
    'Bladesinger Wizard': [60, 22],
    'Genie Paladin': [64, 22],
    'Knowledge Cleric': [39, 22],
    'Moon Bard': [47, 34],
    'Scion of the Three Rogue': [60, 14],
    'Spellfire Sorcerer': [38, 33],
    'Winter Walker Ranger': [74, 35],
  },
  XPHB: {
    'Aberrant Sorcerer': [50, 12],
    'Abjurer Wizard': [49, 27],
    'Ancients Paladin': [54, 24],
    'Arcane Trickster Rogue': [48, 30],
    'Archfey Warlock': [54, 33],
    'Assassin Rogue': [36, 28],
    'Battle Master Fighter': [60, 15],
    'Beast Master Ranger': [43, 38],
    'Berserker Barbarian': [38, 27],
    'Celestial Warlock': [51, 29],
    'Champion Fighter': [57, 23],
    'Clockwork Sorcerer': [44, 25],
    'Dance Bard': [46, 16],
    'Devotion Paladin': [45, 26],
    'Diviner Wizard': [46, 20],
    'Draconic Sorcerer': [59, 13],
    'Eldritch Knight Fighter': [57, 26],
    'Elements Monk': [45, 22],
    'Evoker Wizard': [48, 26],
    'Fey Wanderer Ranger': [43, 12],
    'Fiend Warlock': [46, 22],
    'Glamour Bard': [36, 24],
    'Gloom Stalker Ranger': [72, 43],
    'Glory Paladin': [53, 17],
    'Great Old One Warlock': [50, 11],
    'Hunter Ranger': [42, 24],
    'Illusionist Wizard': [56, 27],
    'Land Druid': [49, 33],
    'Life Cleric': [50, 9, 10, 3, 95, 96],
    'Light Cleric': [45, 23],
    'Lore Bard': [46, 25],
    'Mercy Monk': [50, 23],
    'Moon Druid': [52, 28],
    'Open Hand Monk': [47, 17],
    'Psi Warrior Fighter': [49, 28],
    'Sea Druid': [49, 17],
    'Shadow Monk': [33, 33],
    'Soulknife Rogue': [50, 24],
    'Stars Druid': [48, 24],
    'Thief Rogue': [42, 27],
    'Trickery Cleric': [48, 36],
    'Valor Bard': [48, 23],
    'Vengeance Paladin': [47, 32],
    'War Cleric': [47, 35],
    'Wild Heart Barbarian': [48, 41],
    'Wild Magic Sorcerer': [51, 39],
    'World Tree Barbarian': [58, 14],
    'Zealot Barbarian': [40, 22],
  },
  BGG: {
    'Giant Barbarian': [55, 27],
  },
  DMG: {
    'Death Cleric': [43, 21],
  },
  DSotDQ: {
    'Lunar Sorcerer': [50, 7],
  },
  EGW: {
    'Chronurgy Wizard': [43, 19],
    'Echo Knight Fighter': [68, 15],
    'Graviturgy Wizard': [54, 23],
  },
  FTD: {
    'Ascendant Dragon Monk': [55.5, 38],
    'Drakewarden Ranger': [77, 7],
  },
  PHB: {
    'Battle Master Fighter': [50, 42],
    'Totem Warrior Barbarian': [50, 30],
    'Wild Sorcerer': [55, 16, 0, -4, 100, 100],
  },
  SCAG: {
    'Arcana Cleric': [46, 7],
    'Purple Dragon Knight (Banneret) Fighter': [59, 10],
  },
  TCE: {
    'Aberrant Mind Sorcerer': [55, 20],
    'Alchemist Artificer': [70, 18],
    'Armorer Artificer': [46, 25],
    'Artillerist Artificer': [60, 17],
    'Astral Self Monk': [48, 12],
    'Battle Smith Artificer': [73, 28],
    'Beast Barbarian': [60, 15],
    'Bladesinging Wizard': [74, 32],
    'Clockwork Soul Sorcerer': [54, 13],
    'Creation Bard': [57, 16, 0, 3, 100, 100],
    'Eloquence Bard': [48, 10],
    'Fathomless Warlock': [30, 8],
    'Fey Wanderer Ranger': [57, 7],
    'Genie Warlock': [22, 37],
    'Glory Paladin': [58, 10],
    'Mercy Monk': [32, 17],
    'Order Cleric': [54, 7],
    'Peace Cleric': [66, 7],
    'Phantom Rogue': [46, 16],
    'Psi Warrior Fighter': [54, 18],
    'Rune Knight Fighter': [40, 8],
    'Scribes Wizard': [65, 15],
    'Soulknife Rogue': [60, 15],
    'Spores Druid': [56, 25],
    'Stars Druid': [52, 17],
    'Swarmkeeper Ranger': [60, 20],
    'Twilight Cleric': [57, 10],
    'Watchers Paladin': [56, 12],
    'Wild Magic Barbarian': [20, 14],
    'Wildfire Druid': [25, 13],
  },
  VRGR: {
    'Spirits Bard': [45, 30],
    'Undead Warlock': [40, 9],
  },
  XGE: {
    'Celestial Warlock': [53, 16],
    'Conquest Paladin': [47, 13],
    'Dreams Druid': [55, 12],
    'Forge Cleric': [67, 28],
    'Grave Cleric': [60, 8],
    'Hexblade Warlock': [74, 15],
    'Redemption Paladin': [45, 13],
    'Shepherd Druid': [64, 25],
    'War Wizard': [46, 17],
  },
};
/** Pictures that aren't listed: the older books have full figures with the head near the top edge, the newer framed art has it lower. */
const HEAD_AT_TOP = /classes\/(TCE|XGE|SCAG|VRGR|EGW|FTD|DSotDQ|BGG|DMG|PHB)\//;

export function knownFace(url: string): Face | undefined {
  const [, book, name] = /classes\/([^/]+)\/(.+)\.\w+$/.exec(decodeURIComponent(url)) ?? [];
  return FACES[book]?.[name];
}
function faceIn(url: string): Pick<SubclassPic, 'face' | 'part'> {
  const [x, y, ...part] = knownFace(url) ?? (HEAD_AT_TOP.test(url) ? [50, 10] : [50, 25]);
  return { face: [x, y], part: part.length ? (part as SubclassPic['part']) : undefined };
}

/** A picture for a subclass: its own (or its place in Xanathar's group picture), else its reprint's, else the class's. */
export function subclassPic(view: DataView, cls: Any, sub: Any): SubclassPic | undefined {
  const group = sub.source === 'XGE' ? XGE_GROUPS[cls.name] : undefined;
  const face = group?.faces[sub.shortName];
  const url = face && imageUrl(view, { type: 'internal', path: `classes/XGE/${cls.name}.webp` });
  // The line under the picture that names them stays out.
  if (url) return { art: { url }, face, part: [face[0] - group.wide / 2, 0, face[0] + group.wide / 2, 92] };

  const own = fluffArt(view, 'subclass', sub);
  if (own) return { art: own, ...faceIn(own.url) };

  for (const r of sub.reprintedAs ?? []) {
    // "Abjurer|Wizard|XPHB|XPHB": short name, class, class source, source
    const [short, className, , source] = String(typeof r === 'string' ? r : r?.uid ?? '').split('|');
    const reprint = view.data.classes
      .filter((c) => c.name === className)
      .flatMap((c) => c.subclasses ?? [])
      .find((s: Any) => s.shortName === short && s.source === source);
    const art = reprint && fluffArt(view, 'subclass', reprint);
    if (art) return { art, ...faceIn(art.url) };
  }

  const art = fluffArt(view, 'class', cls);
  return art && { art, pos: '50% 18%', generic: true };
}
