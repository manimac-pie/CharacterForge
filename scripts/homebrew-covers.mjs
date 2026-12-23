/*
 * Lists the cover picture of every homebrew book in 5etools' homebrew repo → src/data/homebrewCovers.json.
 * The repo's own index has no covers (they're inside each book's file), so the search list would have none without this.
 * Books added to the repo later still work; their cover shows once the book is opened. Re-run now and then:
 *   npm run covers
 */
import { writeFileSync } from 'node:fs';

const REPO = 'https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/';
const GITHUB = 'https://raw.githubusercontent.com/';
/** Kinds of content a character can use. Same list as CHAR_PROPS in src/data/homebrew.ts. */
const PROPS = ['race', 'subrace', 'class', 'subclass', 'background', 'feat', 'optionalfeature', 'spell', 'item', 'baseitem', 'magicvariant'];

const props = await (await fetch(`${REPO}_generated/index-props.json`)).json();
const paths = [...new Set(PROPS.flatMap((p) => Object.keys(props[p] ?? {})))].sort();
const covers = {};
let failed = 0;
const queue = [...paths];
await Promise.all(
  Array.from({ length: 12 }, async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      try {
        const res = await fetch(REPO + path.split('/').map(encodeURIComponent).join('/'));
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        const url = [...(json.book ?? []), ...(json.adventure ?? [])].map((b) => b.cover?.url ?? b.coverUrl).find(Boolean);
        if (url?.startsWith(GITHUB)) covers[path] = url.slice(GITHUB.length);
      } catch (e) {
        failed++;
        console.error(`${path}: ${e.message}`);
      }
    }
  }),
);
const sorted = Object.fromEntries(Object.entries(covers).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(new URL('../src/data/homebrewCovers.json', import.meta.url), JSON.stringify(sorted, null, 1) + '\n');
console.log(`${Object.keys(covers).length} covers from ${paths.length} files${failed ? `, ${failed} failed` : ''}`);
