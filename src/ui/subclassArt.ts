import type { DataView } from '../data/view';
import { type Any } from '../data/util';
import { type ArtRef, fluffArt, imageUrl } from './Art';

export interface SubclassPic {
  art: ArtRef;
  /** CSS object-position that keeps the character's face in the picture. */
  pos: string;
  /** Only the class's own picture was available. */
  generic?: boolean;
}

/**
 * Xanathar's Guide shows its subclasses together in one wide picture per class ("Left to Right: Samurai, Cavalier, and
 * Arcane Archer"). This is where each one stands, in % from the left.
 */
const XGE_GROUPS: Record<string, Record<string, number>> = {
  Barbarian: { Zealot: 51, 'Storm Herald': 73, 'Ancestral Guardian': 92 },
  Bard: { Glamour: 48, Swords: 69, Whispers: 92 },
  Fighter: { Samurai: 57, Cavalier: 78, 'Arcane Archer': 97 },
  Monk: { 'Drunken Master': 60, Kensei: 79, 'Sun Soul': 95 },
  Ranger: { 'Horizon Walker': 54, 'Monster Slayer': 76, 'Gloom Stalker': 97 },
  Rogue: { Swashbuckler: 57, Mastermind: 72, Inquisitive: 83, Scout: 96 },
  Sorcerer: { 'Divine Soul': 61, Storm: 80, Shadow: 97 },
};

/** Pictures whose subject isn't where the rest of its book's art has it. */
const FACES: [string, string][] = [
  ['AU/Arcane Archer', '50% 3%'],
  ['AU/Arcana Domain', '50% 5%'],
  ['AU/Necromancer', '50% 5%'],
  ['EFA/Artillerist', '50% 2%'],
  ['EFA/Battle Smith', '50% 5%'],
  ['XPHB/Dance', '50% 8%'],
  ['XPHB/Draconic', '50% 5%'],
  ['XPHB/Eldritch Knight', '62% 20%'],
  ['XPHB/Great Old One', '50% 2%'],
  ['XPHB/Life', '50% 2%'],
  ['XPHB/Open Hand', '50% 6%'],
  ['EGW/Echo Knight', '80% 3%'],
  ['FTD/Ascendant Dragon', '50% 20%'],
  ['PHB/Battle Master', '50% 40%'],
  ['TCE/Battle Smith', '90% 10%'],
  ['TCE/Bladesinging', '70% 12%'],
  ['TCE/Creation', '65% 3%'],
  ['TCE/Mercy', '22% 3%'],
  ['TCE/Wild Magic', '20% 3%'],
  ['TCE/Wildfire', '19% 5%'],
];
/** Older books: full figures with the head near the top edge. The newer framed art has it lower. */
const HEAD_AT_TOP = /classes\/(TCE|XGE|SCAG|VRGR|EGW|FTD|DSotDQ|BGG|DMG|PHB)\//;

function facePos(url: string): string {
  const u = decodeURIComponent(url);
  return FACES.find(([k]) => u.includes(`classes/${k}`))?.[1] ?? (HEAD_AT_TOP.test(u) ? '50% 3%' : '50% 20%');
}

/** A picture for a subclass: its own (or its place in Xanathar's group picture), else its reprint's, else the class's. */
export function subclassPic(view: DataView, cls: Any, sub: Any): SubclassPic | undefined {
  const x = sub.source === 'XGE' ? XGE_GROUPS[cls.name]?.[sub.shortName] : undefined;
  const group = x === undefined ? undefined : imageUrl(view, { type: 'internal', path: `classes/XGE/${cls.name}.webp` });
  if (group) return { art: { url: group }, pos: `${x}% 5%` };

  const own = fluffArt(view, 'subclass', sub);
  if (own) return { art: own, pos: facePos(own.url) };

  for (const r of sub.reprintedAs ?? []) {
    // "Abjurer|Wizard|XPHB|XPHB": short name, class, class source, source
    const [short, className, , source] = String(typeof r === 'string' ? r : r?.uid ?? '').split('|');
    const reprint = view.data.classes
      .filter((c) => c.name === className)
      .flatMap((c) => c.subclasses ?? [])
      .find((s: Any) => s.shortName === short && s.source === source);
    const art = reprint && fluffArt(view, 'subclass', reprint);
    if (art) return { art, pos: facePos(art.url) };
  }

  const art = fluffArt(view, 'class', cls);
  return art && { art, pos: '50% 18%', generic: true };
}
