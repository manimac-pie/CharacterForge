import { DEFAULT_DATA_URL, DEFAULT_IMAGE_URL } from '../data/loader';

export type Edition = '2014' | '2024';
/** 2014 rules = 5e, 2024 rules = 5.5e. */
export const EDITION_LABELS: Record<Edition, string> = { '2014': '5e', '2024': '5.5e' };
export type AbilityMethod = 'pointbuy' | 'standard' | 'roll' | 'manual';
export type HpMethod = 'average' | 'roll' | 'max' | 'manual';

export const HP_METHOD_LABELS: Record<HpMethod, string> = { average: 'Average', roll: 'Roll', max: 'Maximum', manual: 'Manual' };

export interface Settings {
  edition: Edition;
  sources: string[];
  abilityMethod: AbilityMethod;
  hpMethod: HpMethod;
  /** 2014 optional rule: feats instead of ASIs. Always on for 2024. */
  feats: boolean;
  /** 2014 Tasha's "Customizing Your Origin": move species ability bonuses freely. */
  customOrigin: boolean;
  startingGear: 'equipment' | 'gold';
  dataUrl: string;
  imageUrl: string;
  /** Homebrew / third-party files: paths in 5etools' homebrew repo, full URLs, or uploaded files ("upload:…"). */
  homebrew: string[];
  /** The contents of uploaded homebrew files, by their entry in `homebrew`. Saved with the character, as nothing is kept between visits. */
  homebrewFiles?: Record<string, unknown>;
}

export const CORE_SOURCES: Record<Edition, string[]> = {
  '2014': ['PHB', 'DMG', 'XGE', 'TCE'],
  '2024': ['XPHB', 'XDMG'],
};

export function defaultSettings(edition: Edition = '2024'): Settings {
  return {
    edition,
    sources: [...CORE_SOURCES[edition]],
    abilityMethod: 'pointbuy',
    hpMethod: 'average',
    feats: true,
    customOrigin: false,
    startingGear: 'equipment',
    dataUrl: DEFAULT_DATA_URL,
    imageUrl: DEFAULT_IMAGE_URL,
    homebrew: [],
  };
}

/** Switch rules edition: swap the old edition's core books for the new one's, keeping any other books picked. */
export function switchEdition(s: Settings, ed: Edition): Settings {
  if (s.edition === ed) return s;
  return { ...s, edition: ed, sources: [...new Set([...s.sources.filter((x) => !CORE_SOURCES[s.edition].includes(x)), ...CORE_SOURCES[ed]])] };
}

export const ABILITY_METHOD_LABELS: Record<AbilityMethod, string> = {
  pointbuy: 'Point buy (27 points)',
  standard: 'Standard array (15, 14, 13, 12, 10, 8)',
  roll: 'Roll 4d6, drop lowest',
  manual: 'Manual entry',
};
