/* eslint-disable @typescript-eslint/no-explicit-any */
/** Beasts from the Monster Manuals and the ranger's primal beasts, with their stat block as book entries so it shows like any other text. */
import { ABILITIES, type Any, mod, signed, titleCase } from './util';

const SIZES: Record<string, string> = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
const ALIGNMENTS: Record<string, string> = { U: 'unaligned', N: 'neutral' };

/** The files they're in. The 2024 Player's Handbook's beasts are in the Monster Manual's file. */
export const BEAST_FILES = ['bestiary/bestiary-mm.json', 'bestiary/bestiary-tce.json', 'bestiary/bestiary-xmm.json', 'bestiary/bestiary-xphb.json'];

const typeOf = (m: Any): Any => (typeof m.type === 'string' ? { type: m.type } : (m.type ?? {}));

/** "1/4" */
export const beastCr = (b: Any): string => String(typeof b.cr === 'string' ? b.cr : (b.cr?.cr ?? ''));
/** "1/4" → 0.25 */
export function crValue(cr: string): number {
  const [n, d] = cr.split('/').map(Number);
  return d ? n / d : n;
}
export const canFly = (b: Any): boolean => !!b.speed?.fly;

function speedText(b: Any): string {
  const feet = (v: any) => (typeof v === 'object' ? v?.number : v);
  return Object.entries((b.speed ?? {}) as Any)
    .filter(([, v]) => feet(v))
    .map(([k, v]) => `${k === 'walk' ? '' : `${titleCase(k)} `}${feet(v)} ft.`)
    .join(', ');
}

function acText(b: Any): string {
  const a = b.ac?.[0];
  if (typeof a === 'number') return String(a);
  return a?.special ?? `${a?.ac ?? ''}${a?.from?.length ? ` (${a.from.join(', ')})` : ''}`;
}

/** "CR 1/4 · AC 12 · HP 11 · Speed 40 ft."; nothing for a primal beast, whose numbers follow your level. */
export function beastLine(b: Any): string {
  const cr = beastCr(b);
  return cr ? `CR ${cr} · AC ${acText(b)} · HP ${b.hp?.average ?? ''} · Speed ${speedText(b)}` : '';
}

function statBlock(b: Any): any[] {
  const cr = beastCr(b);
  const list = (o: Any | undefined) => Object.entries(o ?? {}).map(([k, v]) => `${k.length === 3 ? k.toUpperCase() : titleCase(k)} ${v}`).join(', ');
  const plain = (l: any[] | undefined) => (l ?? []).filter((x) => typeof x === 'string').map(titleCase).join(', ');
  const facts: [string, string | undefined][] = [
    ['Saves', list(b.save)],
    ['Skills', list(b.skill)],
    ['Resistances', plain(b.resist)],
    ['Immunities', [plain(b.immune), plain(b.conditionImmune)].filter(Boolean).join('; ')],
    ['Senses', [...(b.senses ?? []), b.passive !== undefined ? `Passive Perception ${b.passive}` : ''].filter(Boolean).join(', ')],
    ['Languages', (b.languages ?? []).join(', ')],
    ['Proficiency Bonus', b.pbNote],
  ];
  const line = (pairs: [string, string | undefined][]) => pairs.filter(([, v]) => v).map(([k, v]) => `{@b ${k}} ${v}`).join(' · ');
  const named = (l: any[] | undefined) => (l ?? []).map((x) => ({ type: 'entries', name: x.name, entries: x.entries ?? [] }));
  const part = (name: string, l: any[] | undefined) => (l?.length ? [{ type: 'entries', name, entries: named(l) }] : []);
  const hp = b.hp?.special ?? `${b.hp?.average ?? ''}${b.hp?.formula ? ` (${b.hp.formula})` : ''}`;
  return [
    `{@i ${(b.size ?? []).map((s: string) => SIZES[s] ?? s).join(' or ')} beast, ${ALIGNMENTS[b.alignment?.[0]] ?? 'unaligned'}${cr ? `; CR ${cr}` : ''}}`,
    `{@b AC} ${acText(b)}`,
    `{@b HP} ${hp}`,
    `{@b Speed} ${speedText(b)}`,
    { type: 'table', colLabels: ABILITIES.map((a) => a.toUpperCase()), rows: [ABILITIES.map((a) => String(b[a] ?? 10)), ABILITIES.map((a) => signed(mod(b[a] ?? 10)))] },
    ...facts.filter(([, v]) => v).map((f) => line([f])),
    ...part('Traits', b.trait),
    ...part('Actions', b.action),
    ...part('Bonus Actions', b.bonus),
    ...part('Reactions', b.reaction),
  ];
}

/** The beasts a character can turn into or have at their side: single ones with a challenge rating, and the ranger's primal beasts. */
export function beastsFrom(monsters: Any[]): Any[] {
  return monsters
    .filter((m) => typeOf(m).type === 'beast' && !typeOf(m).swarmSize && (beastCr(m) || /^Ranger\|/.test(m.summonedByClass ?? '')))
    .map((m) => ({ ...m, beast: true, edition: /^X/.test(m.source) ? 'one' : 'classic', entries: statBlock(m) }));
}
