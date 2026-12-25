import { describe, expect, it } from 'vitest';
import { stripTags } from '../data/tags';

describe('inline tags', () => {
  it('names a subclass, not its book', () => {
    expect(stripTags('The {@subclass Alchemist|Artificer|EFA|EFA} and {@subclass Battle Smith|Artificer|EFA|EFA} subclasses')).toBe('The Alchemist and Battle Smith subclasses');
    expect(stripTags('{@subclass Castigation|Paladin|XPHB|CrookedMoon24|Oath of Castigation}')).toBe('Oath of Castigation');
  });
  it('names gods and cards, not their books', () => {
    expect(stripTags('{@deity Azuth|Faerûnian|SCAG}, {@deity Bane} and {@deity Lolth|Drow|MTF|Lolth\'s}')).toBe("Azuth, Bane and Lolth's");
    expect(stripTags('{@card Balance|Deck of Many More Things|BMT}')).toBe('Balance');
  });
  it('still uses the third part of other references as their display text', () => {
    expect(stripTags('{@spell Fireball|XPHB} and {@item Longsword|XPHB|a longsword}')).toBe('Fireball and a longsword');
  });
});
