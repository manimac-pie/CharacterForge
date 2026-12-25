/* eslint-disable @typescript-eslint/no-explicit-any */
export type Any = Record<string, any>;

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

export const SKILLS: { name: string; ability: Ability }[] = [
  { name: 'acrobatics', ability: 'dex' },
  { name: 'animal handling', ability: 'wis' },
  { name: 'arcana', ability: 'int' },
  { name: 'athletics', ability: 'str' },
  { name: 'deception', ability: 'cha' },
  { name: 'history', ability: 'int' },
  { name: 'insight', ability: 'wis' },
  { name: 'intimidation', ability: 'cha' },
  { name: 'investigation', ability: 'int' },
  { name: 'medicine', ability: 'wis' },
  { name: 'nature', ability: 'int' },
  { name: 'perception', ability: 'wis' },
  { name: 'performance', ability: 'cha' },
  { name: 'persuasion', ability: 'cha' },
  { name: 'religion', ability: 'int' },
  { name: 'sleight of hand', ability: 'dex' },
  { name: 'stealth', ability: 'dex' },
  { name: 'survival', ability: 'wis' },
];
export const SKILL_NAMES = SKILLS.map((s) => s.name);

/** Canonical reference string used everywhere in the character model: "Name|SOURCE". */
export function refOf(e: Any): string {
  return `${e.name}|${e.source}`;
}

/** Parses 5etools-style "name|source" (source optional, case-insensitive). */
export function parseRef(ref: string, defaultSource = 'PHB'): { name: string; source: string } {
  const clean = ref.split('#')[0];
  const [name, source] = clean.split('|');
  return { name: name.trim(), source: (source || defaultSource).trim() };
}

export function sameRef(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** Escapes text so it matches itself literally inside a RegExp (names from the data can hold "(" or "+"). */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function lcKey(name: string, source: string): string {
  return `${name}|${source}`.toLowerCase();
}

export function titleCase(s: string): string {
  return s.replace(/(^|[\s(/-])([a-z])/g, (_m, pre: string, c: string) => pre + c.toUpperCase()).replace(/ Of /g, ' of ');
}

export function mod(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** What comes after dice: " + 3", " − 1", or nothing. */
export function plusText(n: number): string {
  return n ? ` ${n > 0 ? '+' : '−'} ${Math.abs(n)}` : '';
}

export function clone<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

export function uniq<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Source of a reprintedAs entry ("Soldier|XPHB", "Life|Cleric|XPHB|XPHB", or {uid}). */
export function reprintSource(r: any): string {
  const s = typeof r === 'string' ? r : r?.uid ?? '';
  const parts = s.split('|');
  return (parts[parts.length - 1] || '').toUpperCase();
}

export function copperToCoins(cp: number): { pp: number; gp: number; ep: number; sp: number; cp: number } {
  let rest = Math.max(0, Math.round(cp));
  const gp = Math.floor(rest / 100);
  rest -= gp * 100;
  const sp = Math.floor(rest / 10);
  rest -= sp * 10;
  return { pp: 0, gp, ep: 0, sp, cp: rest };
}

export function rollDice(count: number, faces: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(1 + Math.floor(Math.random() * faces));
  return out;
}
