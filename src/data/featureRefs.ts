/* eslint-disable @typescript-eslint/no-explicit-any */
import { classFeatureKey, parseClassFeatureRef, parseSubclassFeatureRef, subclassFeatureKey } from './loader';
import type { Any } from './util';
import type { DataView } from './view';

/** The entity a "ref…" entry in book text stands for (e.g. Warden inside Primal Order), whose text belongs in its place. */
export function refEntity(e: any, view?: DataView): Any | undefined {
  if (!view) return undefined;
  switch (e?.type) {
    case 'refClassFeature': {
      const p = parseClassFeatureRef(e.classFeature);
      return view.data.classFeatures.get(classFeatureKey(p.name, p.className, p.classSource, p.level, p.source));
    }
    case 'refSubclassFeature': {
      const p = parseSubclassFeatureRef(e.subclassFeature);
      return view.data.subclassFeatures.get(subclassFeatureKey(p.name, p.className, p.classSource, p.scShort, p.scSource, p.level, p.source));
    }
    case 'refOptionalfeature':
      return view.findOptionalFeature(e.optionalfeature);
    case 'refFeat':
      return view.findFeat(e.feat);
    default:
      return undefined;
  }
}
