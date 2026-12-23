import { describe, expect, it } from 'vitest';
import { brewContents, buildIndex, groupBySeries, parseBrewLink, searchBrews, shareLinkBooks } from '../data/homebrew';

const CM = 'collection/Avantris; Crooked Moon.json';
const GH = 'collection/Ghostfire Gaming; Grim Hollow - Player Pack.json';
const LOG = 'adventure/Baldman Games; Legends of Greyhawk Elemental Evil Rising.json';
const index = buildIndex(
  {
    'Avantris; Crooked Moon.json': { n: ['The Crooked Moon (2024)', 'The Crooked Moon (2014)'], a: ["TCM'24", "TCM'14"] },
    'Ghostfire Gaming; Grim Hollow - Player Pack.json': { n: ['Grim Hollow: Player Pack'], a: ['GH:PP'] },
  },
  { subclass: { [CM]: '', [GH]: '' }, monster: { [LOG]: '' } },
  { CrookedMoon24: CM, CrookedMoon14: CM, GrimHollowPlayerPack: GH, PartneredLoGEER: LOG },
  { [CM]: 'x/cover.webp' },
);

describe('homebrew links', () => {
  it('reads the books of a 5etools share link, each once', () => {
    const link = parseBrewLink(' index.html#blankhash,loadexthomebrew:crookedmoon24~partneredlogeer~crookedmoon14~nosuchbook ');
    expect(link).toEqual({ ids: ['crookedmoon24', 'partneredlogeer', 'crookedmoon14', 'nosuchbook'] });
    const { books, missing } = shareLinkBooks(index, (link as { ids: string[] }).ids);
    expect(books.map((b) => [b.entry, b.usable])).toEqual([[CM, true], [LOG, false]]);
    expect(missing).toBe(1);
  });
  it('reads encoded share links and ones followed by other options', () => {
    expect(parseBrewLink('https://5e.tools/index.html#blankhash%2Cloadexthomebrew%3AcrookedMoon24%7Eabc-2023,other:1')).toEqual({ ids: ['crookedmoon24', 'abc-2023'] });
  });
  it('turns addresses in the homebrew repo into its entries', () => {
    const path = 'collection/Avantris;%20Crooked%20Moon.json';
    for (const base of ['https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/', 'https://github.com/TheGiddyLimit/homebrew/blob/master/']) expect(parseBrewLink(base + path)).toEqual({ entry: CM });
    expect(parseBrewLink('https://github.com/me/brew/blob/main/a.json')).toEqual({ entry: 'https://raw.githubusercontent.com/me/brew/main/a.json' });
    expect(parseBrewLink('https://example.com/a.json')).toEqual({ entry: 'https://example.com/a.json' });
  });
  it('leaves searches alone', () => {
    expect(parseBrewLink('grim hollow')).toBeNull();
    expect(searchBrews(index, 'grim hollow').map((b) => b.title)).toEqual(['Grim Hollow: Player Pack']);
    expect(searchBrews(index, 'greyhawk')).toEqual([]);
  });
});

describe('homebrew books', () => {
  it('gives a book with both editions one title', () => {
    expect(index.byEntry.get(CM)).toMatchObject({ title: 'The Crooked Moon', publisher: 'Avantris' });
  });
  it('groups series and shortens their titles', () => {
    const titles = ['The Crooked Moon', 'Grim Hollow: Player Pack', "Grim Hollow: The Player's Guide (2014)", "The Gunslinger Class: Valda's Spire of Secrets", "Valda's Spire of Secrets (2024)", "Valda's Spire of Secrets: Player Pack 1"];
    expect(groupBySeries(titles.map((title) => ({ title }))).map((g) => [g.series, g.books.map((b) => b.name)])).toEqual([
      [null, ['The Crooked Moon']],
      ['Grim Hollow', ['Player Pack', "Player's Guide (2014)"]],
      ["Valda's Spire of Secrets", ['The Gunslinger Class', "Valda's Spire of Secrets (2024)", 'Player Pack 1']],
    ]);
  });
  it('lists what a file contains, naming things once', () => {
    const c = brewContents(
      { _meta: { sources: [{ json: 'A', full: 'Alpha', authors: ['Someone'] }], edition: 'classic' }, race: [{ name: 'Owl' }, { name: 'Owl' }, { name: 'Bat' }], item: [{ name: 'Rope' }], monster: [{ name: 'X' }] },
      'https://example.com/a.json',
    );
    expect(c).toMatchObject({ title: 'Alpha', publisher: 'Someone', rules: '2014', usable: true });
    expect(c.sections).toEqual([{ label: 'Species', count: 2, names: ['Bat', 'Owl'] }, { label: 'Item', count: 1 }]);
  });
});
