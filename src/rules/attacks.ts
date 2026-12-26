/** What you hit things with: the weapons you carry, and your fists, claws or horns. */
import { isMundane } from '../data/magicItems';
import { type Ability, type Any, plusText, signed } from '../data/util';
import type { ClassState } from './analyze';
import type { Attack } from './derive';
import { scaleFromClass } from './foundry';
import type { Grants } from './types';
import { weaponProps } from './weapons';

const DMG_TYPES: Record<string, string> = { B: 'bludgeoning', P: 'piercing', S: 'slashing', N: 'necrotic', R: 'radiant', F: 'fire', C: 'cold', L: 'lightning', T: 'thunder', O: 'force', I: 'poison', A: 'acid', Y: 'psychic' };

/** What decides how somebody fights. */
export interface Fighter {
  grants: Grants;
  classes: ClassState[];
  mod: (a: Ability) => number;
  pb: number;
  /** Not wearing armor or using a shield. */
  bare: boolean;
  /** Has a feature with this name. */
  has: (name: string) => boolean;
  /** Has this fighting style, invocation or feat, from any book. */
  knows: (name: string) => boolean;
  /** The same, from one book: "pact of the blade|xphb". */
  knowsRef: (ref: string) => boolean;
  /** The ordinary weapon a magic one is made from. */
  kindOf: (w: Any) => string;
  proficient: (w: Any) => boolean;
  masteryOf: (w: Any) => string | undefined;
  /** Sneak Attack's dice ("3d6"). */
  sneak?: string;
  /** Why a Heavy weapon is too much for you, if it is. */
  tooHeavy: (ranged: boolean) => string | undefined;
  /** What magic items add to unarmed strikes. */
  unarmedBonus: number;
}

const baseType = (t?: string) => (t || '').split('|')[0];
const plus = (i: Any, k: string) => Number(i[k]) || 0;
/** The average of "2d6", "1d4" or "1". */
function average(dice: string): number {
  const m = /^(\d+)d(\d+)/.exec(dice);
  return m ? (Number(m[1]) * (Number(m[2]) + 1)) / 2 : Number(dice) || 0;
}

function monkOf(f: Fighter): { modern: boolean; die: number } | undefined {
  const st = f.classes.find((c) => c.cls.name === 'Monk');
  const die = st && f.bare ? scaleFromClass(st.cls, 'martial-arts', st.level) : undefined;
  return die ? { modern: st!.cls.edition === 'one', die } : undefined;
}

export function weaponAttacks(f: Fighter, weapons: Any[]): Attack[] {
  const { grants: g, mod } = f;
  const archery = f.knows('Archery');
  const dueling = f.knows('Dueling');
  const throwing = f.knows('Thrown Weapon Fighting');
  const hex = f.has('Hex Warrior');
  const ready = f.has('Battle Ready');
  const pact14 = f.knowsRef('pact of the blade|phb');
  const pact24 = f.knowsRef('pact of the blade|xphb');
  const improved = pact14 && f.knows('Improved Pact Weapon');
  const lifedrinker = f.knowsRef('lifedrinker|phb');
  const monk = monkOf(f);

  return weapons.map((w): Attack => {
    const has = (p: string) => weaponProps(w).includes(p);
    const kind = f.kindOf(w).toLowerCase();
    const ranged = baseType(w.type) === 'R';
    const simple = w.weaponCategory === 'simple';
    const magic = !isMundane(w);
    const notes: string[] = [];

    // A pact weapon: one you conjure, or any magic weapon you bond with.
    const conjured = (!ranged && !!w.weaponCategory) || (improved && ['shortbow', 'longbow', 'light crossbow', 'heavy crossbow'].includes(kind));
    const pact = !w.made && (pact14 || pact24) && (conjured || magic);
    const proficient = f.proficient(w) || pact;

    const abilities: Ability[] = ranged && !has('F') ? ['dex'] : has('F') ? ['str', 'dex'] : ['str'];
    const monkWeapon = !!monk && (g.monkWeapons.has(kind) || (!ranged && (monk.modern ? simple || has('L') : kind === 'shortsword' || (simple && !has('2H') && !has('H')))));
    if (monkWeapon) abilities.push('dex');
    if (ready && magic) abilities.push('int');
    if (w.useAbility) abilities.push(w.useAbility);
    let ability = abilities.reduce((best, x) => (mod(x) > mod(best) ? x : best));
    const asPact = pact && (pact24 || hex);
    if ((asPact || (hex && f.proficient(w) && !has('2H'))) && mod('cha') > mod(ability)) {
      ability = 'cha';
      notes.push(asPact ? 'as your pact weapon' : 'with Hex Warrior');
    } else if (pact && !f.proficient(w)) notes.push('as your pact weapon');

    let bonus = plus(w, 'bonusWeapon');
    if (improved && pact && !bonus && !plus(w, 'bonusWeaponAttack') && !plus(w, 'bonusWeaponDamage')) bonus = 1;
    const hit = mod(ability) + (proficient ? f.pb : 0) + (ranged && archery ? 2 : 0) + bonus + plus(w, 'bonusWeaponAttack') + g.attackBonus;
    // Everything but the +2 of a fighting style that needs a free hand.
    const dmg = mod(ability) + bonus + plus(w, 'bonusWeaponDamage') + (ranged && has('T') && throwing ? 2 : 0);
    const oneHanded = dueling && !ranged && !has('2H') ? 2 : 0;

    let dice = String(w.dmg1 ?? '');
    if (monkWeapon && dice && monk!.die / 2 + 0.5 > average(dice)) dice = `1d${monk!.die}`;
    const versatile = has('V') && w.dmg2 && average(w.dmg2) > average(dice);
    const mastery = f.masteryOf(w);
    const heavy = has('H') ? f.tooHeavy(ranged) : undefined;
    return {
      name: w.name,
      ...(heavy ? { disadvantage: true } : {}),
      bonus: signed(hit),
      damage: dice ? `${dice}${plusText(dmg + oneHanded)} ${DMG_TYPES[w.dmgType] ?? ''}`.trim() : '',
      notes: [
        heavy ? `Disadvantage: ${heavy}` : '',
        w.range ? `range ${w.range}` : '',
        w.attackNote ?? '',
        versatile ? `versatile ${w.dmg2}${oneHanded ? plusText(dmg) : ''}` : '',
        !ranged && has('T') && throwing ? '+2 damage when thrown' : '',
        f.sneak && (ranged || has('F')) ? `Sneak Attack +${f.sneak}` : '',
        lifedrinker && pact ? `+${Math.max(1, mod('cha'))} necrotic` : '',
        mastery ? `mastery: ${mastery}` : '',
        ...notes,
      ]
        .filter(Boolean)
        .join(', '),
    };
  });
}

/** Unarmed strikes: `special` for whoever is good at it (or has claws), `plain` for everyone else. */
export function unarmedAttacks(f: Fighter): { special: Attack[]; plain: Attack[] } {
  const { grants: g, mod } = f;
  const monk = monkOf(f);
  const dancer = f.bare && f.has('Dazzling Footwork') ? f.classes.find((c) => c.cls.name === 'Bard') : undefined;
  const allowed: Ability[] = monk || dancer ? ['str', 'dex'] : ['str'];
  const best = (list: Ability[]) => list.reduce((b, x) => (mod(x) > mod(b) ? x : b));
  const hit = best(allowed);
  const row = (name: string, attack: Ability, dice: string, damage: Ability, types: string[], notes?: string): Attack => ({
    name,
    bonus: signed(mod(attack) + f.pb + f.unarmedBonus + g.attackBonus),
    // 1 plus the modifier is just a number.
    damage: `${dice === '1' ? Math.max(0, 1 + mod(damage) + f.unarmedBonus) : `${dice}${plusText(mod(damage) + f.unarmedBonus)}`} ${types.join(' or ')}`,
    notes,
    unarmed: true,
  });

  // The ways to hit with your fists, of which you'd use the one that hurts most.
  const fists: { dice: string; damage: Ability; notes?: string; own?: boolean }[] = [{ dice: '1', damage: hit }];
  if (monk) fists.push({ dice: `1d${monk.die}`, damage: hit });
  const bardDie = dancer && scaleFromClass(dancer.cls, 'bardic-die', dancer.level);
  if (bardDie) fists.push({ dice: `1d${bardDie}`, damage: 'dex', own: true });
  if (f.knows('Unarmed Fighting')) fists.push({ dice: '1d6', damage: 'str', notes: '1d8 with empty hands', own: true });
  if (f.knows('Tavern Brawler')) fists.push({ dice: '1d4', damage: 'str', own: true });
  const top = (list: typeof fists) => list.reduce((b, x) => (average(x.dice) + mod(x.damage) > average(b.dice) + mod(b.damage) ? x : b));

  const plainStrike = g.strikes.find((x) => !x.dice);
  const force = f.has('Empowered Strikes') ? ['force'] : [];
  const fist = top(fists);
  const punch = row('Unarmed Strike', hit, fist.dice, fist.damage, [...(plainStrike?.types ?? ['bludgeoning']), ...force], fist.notes);

  const natural = g.strikes.filter((x) => x.dice);
  const special = natural.map((x) => {
    const attack = x.attackAbility ? best([x.attackAbility, ...(monk ? allowed : [])]) : hit;
    const damage = x.damageAbility && !(monk && mod(hit) > mod(x.damageAbility)) ? x.damageAbility : attack;
    // A monk's die can replace the claws' own.
    const dice = monk && monk.die / 2 + 0.5 > average(x.dice!) ? `1d${monk.die}` : x.dice!;
    return row(x.name, attack, dice, damage, [...x.types, ...force]);
  });
  // Claws do all that fists do, unless you've learned something better for your fists.
  if (natural.length) return { special: fist.own && average(fist.dice) > average(natural[0].dice!) ? [...special, punch] : special, plain: [] };
  return fist.dice === '1' && !f.unarmedBonus ? { special: [], plain: [punch] } : { special: [punch], plain: [] };
}
