/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Minimal implementation of the 5etools "_copy"/"_mod" inheritance system and
 * race "_versions" expansion. Only what the character builder needs is supported;
 * unknown mod modes are ignored (they only affect descriptive text).
 */
import { type Any, clone } from './util';

const NEVER_COPY = new Set(['_copy', '_mod', '_versions', 'reprintedAs', 'srd', 'srd52', 'basicRules', 'basicRules2024', 'page', 'otherSources']);

export function resolveCopies<T extends Any>(list: T[], matcher: (target: Any, copy: Any) => boolean): T[] {
  const done = new Map<T, T>();
  const visiting = new Set<T>();

  const resolve = (ent: T): T => {
    if (!ent._copy) return ent;
    if (done.has(ent)) return done.get(ent)!;
    if (visiting.has(ent)) return ent;
    visiting.add(ent);
    const base = list.find((o) => o !== ent && matcher(o, ent._copy));
    let out: T;
    if (!base) {
      out = ent;
    } else {
      const resolvedBase = resolve(base);
      out = clone(resolvedBase);
      const preserve: Any = ent._copy._preserve || {};
      for (const k of Object.keys(out)) {
        if (NEVER_COPY.has(k) && !preserve[k] && !preserve['*']) delete (out as Any)[k];
      }
      for (const [k, v] of Object.entries(ent)) {
        if (k === '_copy') continue;
        (out as Any)[k] = clone(v);
      }
      if (ent._copy._mod) applyMods(out, ent._copy._mod);
      delete (out as Any)._copy;
    }
    visiting.delete(ent);
    done.set(ent, out);
    return out;
  };

  return list.map(resolve);
}

export function applyMods(target: Any, mods: Any): void {
  for (const [prop, modOrList] of Object.entries(mods)) {
    const list = Array.isArray(modOrList) ? modOrList : [modOrList];
    for (const m of list) {
      if (m === 'remove') {
        delete target[prop];
        continue;
      }
      if (prop === '*') {
        if (m.mode === 'replaceTxt') {
          for (const k of Object.keys(target)) {
            if (k.startsWith('_') || typeof target[k] !== 'object') continue;
            target[k] = replaceTxt(target[k], m);
          }
        }
        continue;
      }
      applyMod(target, prop, m);
    }
  }
}

function matchesName(item: any, name: string): boolean {
  if (typeof item === 'string') return item === name;
  return item && item.name === name;
}

function applyMod(target: Any, prop: string, m: Any): void {
  const items = m.items === undefined ? [] : Array.isArray(m.items) ? m.items : [m.items];
  const arr = (): any[] => {
    if (!Array.isArray(target[prop])) target[prop] = [];
    return target[prop];
  };
  switch (m.mode) {
    case 'appendArr':
      arr().push(...clone(items));
      break;
    case 'prependArr':
      arr().unshift(...clone(items));
      break;
    case 'appendIfNotExistsArr': {
      const a = arr();
      for (const it of items) if (!a.some((x) => JSON.stringify(x) === JSON.stringify(it))) a.push(clone(it));
      break;
    }
    case 'insertArr':
      // -1: at the end.
      arr().splice(m.index === -1 ? arr().length : (m.index ?? 0), 0, ...clone(items));
      break;
    case 'replaceArr':
    case 'replaceOrAppendArr': {
      const a = arr();
      const replace = m.replace;
      const idx =
        typeof replace === 'object' && replace !== null && 'index' in replace
          ? replace.index
          : a.findIndex((x) => (replace?.regex ? typeof x === 'string' && new RegExp(replace.regex, replace.flags ?? '').test(x) : matchesName(x, typeof replace === 'object' ? replace?.name : replace)));
      if (idx >= 0) a.splice(idx, 1, ...clone(items));
      else if (m.mode === 'replaceOrAppendArr') a.push(...clone(items));
      break;
    }
    case 'removeArr': {
      const names: any[] = m.names === undefined ? [] : Array.isArray(m.names) ? m.names : [m.names];
      if (Array.isArray(target[prop])) {
        target[prop] = target[prop].filter((x: any) => !names.some((n) => matchesName(x, n)) && !items.some((it: any) => JSON.stringify(it) === JSON.stringify(x)));
      }
      break;
    }
    case 'replaceTxt':
      if (target[prop] !== undefined) target[prop] = replaceTxt(target[prop], m);
      break;
    case 'setProp':
    case 'setProps':
      if (m.prop) target[prop] = { ...(target[prop] || {}), [m.prop]: clone(m.value) };
      break;
    default:
      // scalarAddProp, calculateProp, etc. — ignored; they only touch creature data.
      break;
  }
}

function replaceTxt(node: any, m: Any): any {
  if (!m.replace) return node;
  let re: RegExp;
  try {
    re = new RegExp(m.replace, m.flags || 'g');
  } catch {
    return node;
  }
  const walk = (n: any): any => {
    if (typeof n === 'string') return n.replace(re, m.with ?? '');
    if (Array.isArray(n)) return n.map(walk);
    if (n && typeof n === 'object') {
      const o: Any = {};
      for (const [k, v] of Object.entries(n)) o[k] = k === 'type' ? v : walk(v);
      return o;
    }
    return n;
  };
  return walk(node);
}

/** Expands a race's `_versions` into concrete variant objects (2024 lineages, dragonborn colours, etc.). */
export function expandVersions(base: Any): Any[] {
  if (!Array.isArray(base._versions)) return [];
  const out: Any[] = [];
  for (const ver of base._versions) {
    if (ver._abstract && Array.isArray(ver._implementations)) {
      for (const impl of ver._implementations) {
        const vars: Any = impl._variables || {};
        let abs = JSON.stringify(ver._abstract);
        for (const [k, v] of Object.entries(vars)) abs = abs.split(`{{${k}}}`).join(String(v));
        const merged = { ...JSON.parse(abs), ...impl };
        delete merged._variables;
        // The chromatic dragonborn's resistance is kept with the text's variables instead of beside them.
        if (Array.isArray(vars.resist) && !merged.resist) merged.resist = vars.resist;
        out.push(buildVersion(base, merged));
      }
    } else {
      out.push(buildVersion(base, ver));
    }
  }
  return out;
}

function buildVersion(base: Any, ver: Any): Any {
  const out = clone(base);
  delete out._versions;
  for (const [k, v] of Object.entries(ver)) {
    if (k === '_mod') continue;
    out[k] = clone(v);
  }
  if (ver._mod) applyMods(out, ver._mod);
  out._versionOf = base.name;
  return out;
}
