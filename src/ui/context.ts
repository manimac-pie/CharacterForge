import { createContext, useContext } from 'react';
import type { DataView } from '../data/view';
import type { Character } from '../model/character';
import type { Sheet } from '../rules/derive';
import type { StepId } from '../rules/types';

export interface UiPrefs {
  dark: boolean;
  showArt: boolean;
  /** Keep the character summary drawer pinned open on wide screens. */
  pinned: boolean;
}

export interface AppCtx {
  view: DataView;
  char: Character;
  sheet: Sheet;
  setChar: (fn: (c: Character) => Character) => void;
  setChoice: (id: string, values: string[]) => void;
  ui: UiPrefs;
  goStep: (s: StepId | 'review') => void;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('App context missing');
  return c;
}
