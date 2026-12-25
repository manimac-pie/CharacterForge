/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Interprets the passive "active effects" in 5etools' Foundry VTT data
 * (class/foundry.json, foundry-feats.json, foundry-races.json, foundry-optionalfeatures.json).
 * Only effects that change numbers on a character sheet are applied (speed, AC, HP,
 * senses, resistances, ability scores, initiative). Roll modes, advantage and
 * attack/damage riders stay as book text.
 */
import { ABILITIES, type Ability, type Any } from '../data/util';
import type { Grants } from './types';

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
const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];

/** AC formulas Foundry uses in `system.attributes.ac.calc`. */
export const AC_CALCS: Record<string, { label: string; base: number; abilities: Ability[]; shield: boolean }> = {
  draconic: { label: 'Draconic Resilience', base: 13, abilities: ['dex'], shield: true },
  unarmoredBarb: { label: 'Unarmored Defense', base: 10, abilities: ['dex', 'con'], shield: true },
  unarmoredMonk: { label: 'Unarmored Defense', base: 10, abilities: ['dex', 'wis'], shield: false },
  unarmoredBard: { label: 'Unarmored Defense', base: 10, abilities: ['dex', 'cha'], shield: true },
  genie: { label: "Genie's Splendor", base: 10, abilities: ['dex', 'cha'], shield: true },
  mage: { label: 'Mage Armor', base: 13, abilities: ['dex'], shield: true },
};

/** Applies the sheet-relevant changes of one passive effect. Returns descriptions of what was applied. */
export function applyChanges(g: Grants, changes: Any[], env: FormulaEnv, from: string, opts: { skipAcBonus?: boolean } = {}): string[] {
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
    if (key === 'custom.ac.bonus.armored' || key === 'custom.ac.bonus.heavy') {
      const n = evalFormula(raw, env) ?? 0;
      if (key.endsWith('armored')) g.acBonusArmored += n;
      else g.acBonusHeavy += n;
      if (n) g.acBonusFrom.push({ from, while: key.endsWith('armored') ? 'armored' : 'heavy' });
      add(`AC +${n} while wearing ${key.endsWith('armored') ? 'armor' : 'heavy armor'}`);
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
      g.speedBonus += signed;
      add(`Speed ${signed > 0 ? '+' : ''}${signed} ft.`);
    } else if ((m = /^system\.attributes\.movement\.(?:speeds\.)?(\w+)$/.exec(key)) && MOVE_MODES.includes(m[1])) {
      const mv = m[1];
      if (typeof raw === 'string' && raw.includes('@attributes.movement.walk') && !/[+\-*/]/.test(raw.replace('@attributes.movement.walk', ''))) {
        g.speeds[mv] = 'walk';
        add(`${mv[0].toUpperCase()}${mv.slice(1)} speed equal to your Speed`);
      } else {
        const n = evalFormula(raw, env);
        if (!n) continue;
        const prev = g.speeds[mv];
        g.speeds[mv] = typeof prev === 'number' ? Math.max(prev, n) : prev === 'walk' ? 'walk' : n;
        add(`${mv[0].toUpperCase()}${mv.slice(1)} speed ${n} ft.`);
      }
    } else if (key === 'system.attributes.ac.calc') {
      if (typeof raw === 'string' && AC_CALCS[raw]) {
        g.acCalcs.add(raw);
        const c = AC_CALCS[raw];
        add(`AC can be ${c.base} + ${c.abilities.map((a) => a.toUpperCase()).join(' + ')}`);
      }
    } else if (key === 'system.attributes.ac.bonus') {
      if (opts.skipAcBonus || mode !== 'ADD') continue;
      const n = evalFormula(raw, env);
      if (!n) continue;
      g.acBonus += n;
      g.acBonusFrom.push({ from, while: 'always' });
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
