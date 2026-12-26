import { ABILITY_NAMES, type Ability } from './util';

/**
 * Converts 5etools inline tags like {@spell Fireball|XPHB} or {@damage 1d6}
 * into readable plain text.
 */
const TAG_RE = /\{@(\w+)\s*([^{}]*?)\}/g;

export function stripTags(text: string): string {
  if (typeof text !== 'string') return '';
  let prev = '';
  let cur = text;
  // Tags can nest, so repeat until stable.
  while (cur !== prev) {
    prev = cur;
    cur = cur.replace(TAG_RE, (_m, tag: string, body: string) => renderTag(tag, body));
  }
  return cur;
}

const attackKinds = (body: string): string => [/m/.test(body) && 'Melee', /r/.test(body) && 'Ranged'].filter(Boolean).join(' or ') || 'Melee';

function renderTag(tag: string, body: string): string {
  const parts = body.split('|');
  switch (tag) {
    case 'b':
    case 'bold':
    case 'i':
    case 'italic':
    case 'u':
    case 'underline':
    case 's':
    case 'strike':
    case 'note':
    case 'code':
      return body;
    case 'dc':
      return `DC ${parts[0]}`;
    case 'hit':
      return Number(parts[0]) >= 0 ? `+${parts[0]}` : parts[0];
    case 'h':
      return 'Hit: ';
    case 'm':
      return 'Miss: ';
    case 'atk': // {@atk mw}, {@atk mw,rw}
      return `${attackKinds(body)} ${/s/.test(body) ? 'Spell' : 'Weapon'} Attack:`;
    case 'atkr': // {@atkr m}, {@atkr m,r}
      return `${attackKinds(body)} Attack Roll:`;
    case 'hitYourSpellAttack':
      return body || 'your spell attack modifier';
    case 'actSave':
      return `${ABILITY_NAMES[body as Ability] ?? body} Saving Throw:`;
    case 'actSaveFail':
      return 'Failure:';
    case 'actSaveSuccess':
      return 'Success:';
    case 'actTrigger':
      return 'Trigger:';
    case 'actResponse':
      return 'Response:';
    case 'recharge':
      return `(Recharge ${parts[0] && parts[0] !== '6' ? `${parts[0]}–` : ''}6)`;
    case 'chance':
      return parts[1] || `${parts[0]} percent`;
    case 'filter':
      return parts[0];
    case 'scaledice':
    case 'scaledamage':
      return parts[2] || parts[0];
    case 'dice':
    case 'damage':
    case 'd20':
      return parts[1] || parts[0];
    case 'area':
      return parts[1] || parts[0];
    case 'book': // {@book chapter 7|XPHB|7}: the third part is a chapter number
    case 'adventure':
    case '5etools':
      return parts[0];
    case 'quickref':
      return parts[4] || parts[0];
    case 'deity': // {@deity Bane|Faerûnian|SCAG|display}, {@card The Fates|Deck of Many Things|DMG|display}
    case 'card':
      return parts[3] || parts[0];
    case 'subclass': // {@subclass Alchemist|Artificer|EFA|EFA|display}
      return parts[4] || parts[0];
    case 'classFeature':
      return parts[5] || parts[0];
    case 'subclassFeature':
      return parts[7] || parts[0];
    default:
      // Most reference tags: {@tag name|source|display}
      return parts[2] || parts[0];
  }
}
