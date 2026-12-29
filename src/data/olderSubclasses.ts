/**
 * Homebrew subclasses written for the 2014 classes, made ready for the 2024 ones.
 * 5etools' own data does this for every official older subclass (Xanathar's, Tasha's…), always the same way: features of
 * levels 1 and 2 come at level 3, where 2024 classes get their subclass, and the rest stays as it is. Homebrew files only
 * have the 2014 version, so without this a 2024 character can't pick any of their subclasses.
 */
import { parseSubclassFeatureRef, subclassFeatureKey } from './loader';
import type { Any } from './util';

/** The 2024 version of a 2014 class, by the books they're in. */
const NEWER: Record<string, string> = { PHB: 'XPHB', TCE: 'EFA' };
const SUBCLASS_LEVEL = 3;

/** 2024 Clerics get this from their class (Blessed Strikes, level 7), so their older subclasses lose it. */
const CLERIC_STRIKES = /^(divine strikes?( \(\w+\))?|potent (spellcasting|cantrip)|blessed strikes?)$/i;

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * The 2024 versions of one homebrew file's subclasses, for those the file doesn't have one of itself.
 * Their moved features are added to `features` and `foundry` under the new level.
 */
export function forNewerClasses(subclasses: Any[], classes: Any[], features: Map<string, Any>, foundry: Map<string, Any>): Any[] {
  const hasOwn = (s: Any, source: string) =>
    subclasses.some((o) => o.className === s.className && o.classSource === source && (same(o.name, s.name) || same(o.shortName, s.shortName))) ||
    // "The Crooked Moon (2014)" next to "(2024)": some of its subclasses have another name in the new version.
    (s.edition === 'classic' && subclasses.some((o) => o.edition === 'one'));

  return subclasses.flatMap((s) => {
    const source = NEWER[s.classSource || 'PHB'];
    if (!source || !classes.some((c) => c.name === s.className && c.source === source) || hasOwn(s, source)) return [];
    const refs = ((s.subclassFeatures ?? []) as string[]).flatMap((ref) => {
      const p = parseSubclassFeatureRef(ref);
      if (s.className === 'Cleric' && p.level === 8 && CLERIC_STRIKES.test(p.name)) return [];
      if (!(p.level < SUBCLASS_LEVEL)) return [ref];
      const key = (cs: string, level: number) => subclassFeatureKey(p.name, p.className, cs, p.scShort, p.scSource, level, p.source);
      for (const m of [features, foundry]) {
        const f = m.get(key(p.classSource, p.level));
        if (f) m.set(key(source, SUBCLASS_LEVEL), { ...f, classSource: source, level: SUBCLASS_LEVEL });
      }
      return [[p.name, p.className, source, p.scShort, p.scSource, SUBCLASS_LEVEL, p.source].join('|')];
    });
    return [{ ...s, classSource: source, subclassFeatures: refs }];
  });
}
