/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Interprets the passive "active effects" in 5etools' Foundry VTT data
 * (class/foundry.json, foundry-feats.json, foundry-races.json, foundry-optionalfeatures.json).
 * Only effects that change numbers on a character sheet are applied (speed, AC, HP,
 * senses, resistances, ability scores, initiative). Roll modes, advantage and
 * attack/damage riders stay as book text.
 */
import { ABILITIES, type Ability, type Any, titleCase } from '../data/util';
import type { AcWhile, CantripBonus, Grants, Unless } from './types';

export interface FormulaEnv {
  totalLevel: number;
  /** Class levels keyed by lowercase class name. */
  classLevels: Record<string, number>;
  mods: Record<string, number>;
  prof: number;
  walk: number;
  /** Resolves @scale.<class>.<column> from the class table. */
  scale: (cls: string, id: string) => number | undefined;
}

/** Effects that are always on: transferred to the actor, not disabled, not timed. */
export function isPassive(effect: Any): boolean {
  return effect?.transfer === true && !effect.disabled && !effect.duration && Array.isArray(effect.changes);
}

const MATH_FNS = ['sign', 'floor', 'ceil', 'max', 'min', 'round', 'abs'];

/** Evaluates Foundry formula values like "@classes.sorcerer.levels" or "(2 * @details.level)". */
export function evalFormula(v: unknown, env: FormulaEnv): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return undefined;
  if (typeof v !== 'string') return undefined;
  let missing = false;
  let expr = v
    .replace(/@classes\.([\w-]+)\.levels/g, (_m, c: string) => String(env.classLevels[c.toLowerCase()] ?? 0))
    .replace(/@details\.level/g, String(env.totalLevel))
    .replace(/@abilities\.(\w+)\.mod/g, (_m, a: string) => String(env.mods[a] ?? 0))
    .replace(/@(attributes\.)?prof\b/g, String(env.prof))
    .replace(/\bPB\b/g, String(env.prof))
    .replace(/@attributes\.movement\.walk/g, String(env.walk))
    .replace(/@scale\.([\w-]+)\.([\w-]+)/g, (_m, c: string, id: string) => {
      const s = env.scale(c, id);
      if (s === undefined) missing = true;
      return String(s ?? 0);
    });
  if (missing || expr.includes('@')) return undefined;
  for (const fn of MATH_FNS) expr = expr.replace(new RegExp(`\\b${fn}\\(`, 'g'), `Math.${fn}(`);
  const check = expr.replace(/Math\.\w+/g, '');
  if (!/^[\d\s+\-*/().,]*$/.test(check) || !check.trim()) return undefined;
  try {
    const n = Function(`"use strict"; return (${expr});`)() as number;
    return Number.isFinite(n) ? n : undefined;
  } catch {
    return undefined;
  }
}

/** Value of a class-table column for @scale lookups (e.g. Monk "Unarmored Movement"). */
export function scaleFromClass(cls: Any | undefined, id: string, level: number): number | undefined {
  if (!cls || level < 1) return undefined;
  for (const grp of cls.classTableGroups ?? []) {
    const labels: string[] = (grp.colLabels ?? []).map((l: string) =>
      String(l)
        .replace(/\{@\w+ ([^|}]+)[^}]*\}/g, '$1')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    );
    const idx = labels.indexOf(id);
    if (idx < 0) continue;
    const cell = grp.rows?.[level - 1]?.[idx];
    if (typeof cell === 'number') return cell;
    if (typeof cell === 'string') {
      const m = /-?\d+/.exec(cell);
      return m ? Number(m[0]) : undefined;
    }
    if (cell && typeof cell === 'object') {
      if (typeof cell.value === 'number') return cell.value;
      if (cell.type === 'dice' && cell.toRoll?.[0]) return cell.toRoll[0].faces;
    }
  }
  return undefined;
}

const ABILITY_SET = new Set<string>(ABILITIES);
const MOVE_MODES = ['fly', 'swim', 'climb', 'burrow'];
const UNLESS_TEXT: Record<Unless, string> = { any: 'without armor or a shield', medium: 'without medium or heavy armor', heavy: 'without heavy armor' };
const AC_WHILE_TEXT: Record<AcWhile, string> = {
  always: '',
  armored: ' while wearing armor',
  heavy: ' while wearing heavy armor',
  notHeavy: ' without heavy armor',
  unarmored: ' without armor or a shield',
  noShield: ' without a shield',
};
const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];

/** AC formulas Foundry uses in `system.attributes.ac.calc`, and College of Dance's own: like a monk, a dancer can't use a shield. */
export const AC_CALCS: Record<string, { base: number; abilities: Ability[]; shield: boolean }> = {
  draconic: { base: 13, abilities: ['dex'], shield: true },
  unarmoredBarb: { base: 10, abilities: ['dex', 'con'], shield: true },
  unarmoredMonk: { base: 10, abilities: ['dex', 'wis'], shield: false },
  unarmoredBard: { base: 10, abilities: ['dex', 'cha'], shield: true },
  dance: { base: 10, abilities: ['dex', 'cha'], shield: false },
  genie: { base: 10, abilities: ['dex', 'cha'], shield: true },
  mage: { base: 13, abilities: ['dex'], shield: true },
};

/** Applies the sheet-relevant changes of one passive effect. Returns descriptions of what was applied. */
export function applyChanges(g: Grants, changes: Any[], env: FormulaEnv, from: string, opts: { skipAcBonus?: boolean; cls?: string } = {}): string[] {
  const done: string[] = [];
  const add = (text: string) => {
    done.push(text);
    g.applied.push({ from, text });
  };
  for (const ch of changes ?? []) {
    const key: string = ch?.key ?? '';
    const mode: string = String(ch?.mode ?? '').toUpperCase();
    const raw = ch?.value;
    let m: RegExpExecArray | null;

    // Custom keys used by the hand-written override table (rules/featureEffects.ts)
    if ((m = /^custom\.ac\.bonus\.(armored|heavy|notHeavy)$/.exec(key))) {
      const n = evalFormula(raw, env) ?? 0;
      if (n) g.acBonuses.push({ from, amount: n, while: m[1] as AcWhile });
      add(`AC +${n}${AC_WHILE_TEXT[m[1] as AcWhile]}`);
      continue;
    }
    if (key === 'custom.resist.heavy') {
      g.resistWhile.push({ types: raw as string[], while: 'heavy' });
      add(`Resistance: ${(raw as string[]).join(', ')}${AC_WHILE_TEXT.heavy}`);
      continue;
    }
    if (key === 'custom.saves.bonus') {
      const saves = (raw.saves ?? ABILITIES) as Ability[];
      g.saveBonus.push({ saves, ability: raw.ability, min: raw.min });
      add(`${saves.length === ABILITIES.length ? 'All' : saves.map((a) => a.toUpperCase()).join(', ')} saving throws: add your ${raw.ability.toUpperCase()} modifier${raw.min ? ` (minimum +${raw.min})` : ''}`);
      continue;
    }
    if (key === 'custom.skills.bonus') {
      for (const skill of raw.skills as string[]) g.skillBonus.push({ skill, ability: raw.ability, min: raw.min });
      add(`${(raw.skills as string[]).map(titleCase).join(', ')}: add your ${raw.ability.toUpperCase()} modifier${raw.min ? ` (minimum +${raw.min})` : ''}`);
      continue;
    }
    if (key === 'custom.checks.athlete') {
      g.halfProfAthlete = true;
      add('Half your proficiency bonus on STR, DEX and CON checks without it');
      continue;
    }
    if (key === 'custom.init.proficient') {
      g.initProf = true;
      add('Initiative: add your proficiency bonus');
      continue;
    }
    if (key === 'custom.passive.perception') {
      g.passivePerception += Number(raw) || 0;
      add(`Passive Perception +${raw}`);
      continue;
    }
    if (key === 'custom.cantrips.bonus') {
      const { anySpell, fromLevel, ...bonus } = raw as CantripBonus & { anySpell?: boolean; fromLevel?: number };
      const cls = opts.cls?.split('|')[0].toLowerCase() ?? '';
      if (fromLevel && (env.classLevels[cls] ?? 0) < fromLevel) continue;
      g.cantripBonus.push({ ...bonus, cls: anySpell ? undefined : opts.cls });
      add(`${bonus.types ? `${bonus.types.map(titleCase).join(', ')} cantrips` : 'Cantrips'}: add your ${bonus.ability.toUpperCase()} modifier to the damage`);
      continue;
    }
    if (key === 'custom.strike') {
      const { name, dice, types } = raw as { name: string; dice: string; types: string[] };
      g.strikes.push({ name, dice, types });
      add(`${name}: ${dice} ${types.join(', ')} damage with unarmed strikes`);
      continue;
    }
    if (key === 'custom.weapon') {
      // Its numbers get better at later class levels.
      const { later, ...weapon } = raw as Any;
      const level = env.classLevels[opts.cls?.split('|')[0].toLowerCase() ?? ''] ?? 0;
      const w = Object.assign({ source: 'Feature', weaponCategory: 'simple', made: true }, weapon, ...((later ?? []) as [number, Any][]).filter(([at]) => at <= level).map(([, x]) => x));
      g.madeWeapons.push(w);
      add(`Attack: ${w.name}`);
      continue;
    }
    if (key === 'custom.attack.bonus') {
      g.attackBonus += Number(raw) || 0;
      add(`All attack rolls +${raw}`);
      continue;
    }
    if (key === 'custom.ac.natural' && raw && typeof raw === 'object') {
      const abilities = (raw.abilities ?? []) as Ability[];
      g.naturalArmor.push({ base: Number(raw.base) || 10, abilities, noArmor: false, from: 'Natural Armor' });
      add(`AC can be ${[raw.base, ...abilities.map((a) => a.toUpperCase())].join(' + ')}`);
      continue;
    }
    if (key === 'custom.ac.mediumDexMax') {
      const n = evalFormula(raw, env) ?? 2;
      g.mediumDexMax = Math.max(g.mediumDexMax, n);
      add(`Medium armor: add up to +${n} DEX to AC`);
      continue;
    }
    if (key === 'custom.saves.all') {
      for (const a of ABILITIES) g.saves.add(a);
      add('Proficiency in all saving throws');
      continue;
    }
    if (key === 'custom.senses.darkvision.extend' && raw && typeof raw === 'object') {
      g.darkvisionExtend.push({ base: Number(raw.base) || 60, extra: Number(raw.extra) || 0 });
      add(`Darkvision ${raw.base} ft (or +${raw.extra} ft if you already have it)`);
      continue;
    }

    if (key === 'system.attributes.movement.walk' || key === 'system.attributes.movement.bonus') {
      if (mode !== 'ADD' && mode !== 'SUBTRACT') continue;
      const n = evalFormula(raw, env);
      if (!n) continue;
      const signed = mode === 'SUBTRACT' ? -n : n;
      const unless = ch.unless as Unless | undefined;
      if (unless) g.speedUnless.push({ mode: 'walk', amount: signed, unless });
      else g.speedBonus += signed;
      add(`Speed ${signed > 0 ? '+' : ''}${signed} ft.${unless ? ` ${UNLESS_TEXT[unless]}` : ''}`);
    } else if ((m = /^system\.attributes\.movement\.(?:speeds\.)?(\w+)$/.exec(key)) && MOVE_MODES.includes(m[1])) {
      const mv = m[1];
      if (ch.where) {
        const amount = String(raw).includes('@attributes.movement.walk') ? 'walk' : (evalFormula(raw, env) ?? 0);
        g.speedWhere.push({ mode: mv, amount, where: ch.where });
        add(`${mv[0].toUpperCase()}${mv.slice(1)} speed ${amount === 'walk' ? 'equal to your Speed' : `${amount} ft.`} (${ch.where})`);
        continue;
      }
      if (typeof raw === 'string' && raw.includes('@attributes.movement.walk') && !/[+\-*/]/.test(raw.replace('@attributes.movement.walk', ''))) {
        g.speeds[mv] = 'walk';
        add(`${mv[0].toUpperCase()}${mv.slice(1)} speed equal to your Speed`);
      } else {
        const n = evalFormula(raw, env);
        if (!n) continue;
        const name = `${mv[0].toUpperCase()}${mv.slice(1)} speed ${n} ft.`;
        if (ch.unless) {
          g.speedUnless.push({ mode: mv, amount: n, unless: ch.unless });
          add(`${name} ${UNLESS_TEXT[ch.unless as Unless]}`);
          continue;
        }
        const prev = g.speeds[mv];
        g.speeds[mv] = typeof prev === 'number' ? Math.max(prev, n) : prev === 'walk' ? 'walk' : n;
        add(name);
      }
    } else if (key === 'system.attributes.ac.calc') {
      if (typeof raw === 'string' && AC_CALCS[raw]) {
        g.acCalcs.set(raw, from.replace(/^.*: /, ''));
        const c = AC_CALCS[raw];
        add(`AC can be ${c.base} + ${c.abilities.map((a) => a.toUpperCase()).join(' + ')}`);
      }
    } else if (key === 'system.attributes.ac.bonus') {
      if (opts.skipAcBonus || mode !== 'ADD') continue;
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.acBonuses.push({ from, amount: n, while: 'always' });
      add(`AC +${n}`);
    } else if (key === 'system.attributes.hp.bonuses.overall') {
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.hpFlat += n;
      add(`Hit point maximum +${n}`);
    } else if (key === 'system.attributes.hp.bonuses.level') {
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.hpPerLevel += n;
      add(`Hit point maximum +${n} per level`);
    } else if (key === 'system.attributes.init.bonus' && mode === 'ADD') {
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.initBonus += n;
      add(`Initiative ${n > 0 ? '+' : ''}${n}`);
    } else if ((m = /^system\.attributes\.senses\.(?:ranges\.)?(\w+)$/.exec(key)) && SENSES.includes(m[1])) {
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.senses[m[1]] = Math.max(g.senses[m[1]] ?? 0, n);
      add(`${m[1][0].toUpperCase()}${m[1].slice(1)} ${n} ft.`);
    } else if (key === 'system.traits.dr.value' || key === 'system.traits.di.value' || key === 'system.traits.ci.value') {
      const set = key.includes('.dr.') ? g.resist : key.includes('.di.') ? g.immune : g.conditionImmune;
      const vals = (Array.isArray(raw) ? raw : String(raw ?? '').split(',')).map((x: any) => String(x).trim().toLowerCase()).filter(Boolean);
      for (const v of vals) set.add(v);
      if (vals.length) add(`${key.includes('.dr.') ? 'Resistance' : 'Immunity'}: ${vals.join(', ')}`);
    } else if ((m = /^system\.abilities\.(\w+)\.value$/.exec(key)) && ABILITY_SET.has(m[1]) && mode === 'ADD') {
      const n = evalFormula(raw, env);
      if (!n) continue;
      const cap = typeof ch.cap === 'number' ? ch.cap : 30;
      g.abilityBonus.push({ ability: m[1] as Ability, amount: n, from, cap });
      add(`${m[1].toUpperCase()} +${n}${cap < 30 ? ` (maximum ${cap})` : ''}`);
    }
  }
  return done;
}
