import type { Character } from './character';

/** Classes in the order they were first taken. */
export function classOrder(c: Character): string[] {
  const seen: string[] = [];
  for (const l of c.levels) if (!seen.includes(l.cls)) seen.push(l.cls);
  // classes with 0 levels (just added) go last
  for (const p of c.classes) if (!seen.includes(p.ref)) seen.push(p.ref);
  return seen;
}

export function classLevel(c: Character, ref: string): number {
  return c.levels.filter((l) => l.cls === ref).length;
}

export function totalLevel(c: Character): number {
  return c.levels.length;
}

export function startingClass(c: Character): string | undefined {
  return c.levels[0]?.cls;
}

/** For each character level, the class level it represents (e.g. 3rd level of Fighter). */
export function levelIndexInfo(c: Character): { cls: string; clsLevel: number; charLevel: number }[] {
  const counts: Record<string, number> = {};
  return c.levels.map((l, i) => {
    counts[l.cls] = (counts[l.cls] ?? 0) + 1;
    return { cls: l.cls, clsLevel: counts[l.cls], charLevel: i + 1 };
  });
}

export function addClass(c: Character, ref: string): Character {
  if (c.classes.some((p) => p.ref === ref)) return c;
  const out = { ...c, classes: [...c.classes, { ref }] };
  if (out.levels.length < 20) out.levels = [...out.levels, { cls: ref }];
  return out;
}

export function removeClass(c: Character, ref: string): Character {
  return { ...c, classes: c.classes.filter((p) => p.ref !== ref), levels: c.levels.filter((l) => l.cls !== ref) };
}

export function setClassLevel(c: Character, ref: string, n: number): Character {
  const cur = classLevel(c, ref);
  let levels = [...c.levels];
  if (n > cur) {
    const add = Math.min(n - cur, 20 - levels.length);
    for (let i = 0; i < add; i++) levels.push({ cls: ref });
  } else if (n < cur) {
    let remove = cur - n;
    for (let i = levels.length - 1; i >= 0 && remove > 0; i--) {
      if (levels[i].cls === ref) {
        levels.splice(i, 1);
        remove--;
      }
    }
  }
  if (n === 0) levels = levels.filter((l) => l.cls !== ref);
  return { ...c, levels };
}

/** Sets the total character level by adding/removing levels of the last-used class. */
export function setTotalLevel(c: Character, n: number): Character {
  n = Math.max(c.levels.length ? 1 : 0, Math.min(20, n));
  const levels = [...c.levels];
  if (!levels.length) return c;
  while (levels.length > n) levels.pop();
  while (levels.length < n) levels.push({ cls: levels[levels.length - 1].cls });
  return { ...c, levels };
}

export function moveLevel(c: Character, from: number, to: number): Character {
  const levels = [...c.levels];
  const [l] = levels.splice(from, 1);
  levels.splice(to, 0, l);
  return { ...c, levels };
}

export function setLevelClass(c: Character, index: number, ref: string): Character {
  const levels = c.levels.map((l, i) => (i === index ? { ...l, cls: ref } : l));
  return { ...c, levels };
}

/** Groups levels by class, keeping the starting class first. */
export function autoOrder(c: Character): Character {
  const order = classOrder(c);
  const levels = order.flatMap((ref) => c.levels.filter((l) => l.cls === ref));
  return { ...c, levels };
}

/**
 * Swap one class for another, keeping its levels where they are in the level order.
 * The old class's subclass, HP rolls and choices (skills, features, spells) are cleared.
 */
export function replaceClass(c: Character, from: string, to: string): Character {
  if (from === to || c.classes.some((p) => p.ref === to)) return c;
  const owned = (id: string) => id.startsWith(`cls:${from}:`) || id.startsWith(`spells:${from}:`) || id.startsWith(`sub:${from}:`);
  return {
    ...c,
    classes: c.classes.map((p) => (p.ref === from ? { ref: to } : p)),
    levels: c.levels.map((l) => (l.cls === from ? { ...l, cls: to, hp: undefined } : l)),
    choices: Object.fromEntries(Object.entries(c.choices).filter(([k]) => !owned(k))),
  };
}
