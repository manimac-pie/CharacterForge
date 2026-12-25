import sprite from '../assets/handbook/icons.svg';

/** A drawing from game-icons.net in the colour of the text around it (names: see icons.svg). */
export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return (
    <svg className={`gi ${className}`} viewBox="0 0 512 512" aria-hidden="true">
      <use href={`${sprite}#${name}`} />
    </svg>
  );
}

export const ABILITY_ICONS: Record<string, string> = { str: 'biceps', dex: 'sprint', con: 'heart-organ', int: 'brain', wis: 'owl', cha: 'drama-masks' };
