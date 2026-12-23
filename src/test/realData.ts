/* Test helper: loads real 5etools data, caching files on disk (./.cache/data) so tests stay fast. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEFAULT_DATA_URL, type GameData, HOMEBREW_URL, loadGameData } from '../data/loader';

const CACHE = join(process.cwd(), '.cache', 'data');
const cached = new Map<string, Promise<GameData>>();

/** `uploads`: uploaded homebrew contents by entry (their entries must also be in `homebrew`). */
export function realData(homebrew: string[] = [], uploads: Record<string, unknown> = {}): Promise<GameData> {
  const key = `${homebrew.join('\n')}\n--uploads--\n${Object.keys(uploads).join('\n')}`;
  if (cached.has(key)) return cached.get(key)!;
  const origFetch = globalThis.fetch;
  const cachingFetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    // Tests read the cached `main` data rather than looking up the latest release.
    if (url.startsWith('https://api.github.com/')) return new Response('{}', { status: 404 });
    const rel = url.startsWith(HOMEBREW_URL) ? `homebrew/${decodeURIComponent(url.slice(HOMEBREW_URL.length))}` : url.replace(DEFAULT_DATA_URL, '');
    const file = join(CACHE, rel);
    if (existsSync(file)) return new Response(readFileSync(file), { status: 200 });
    const res = await origFetch(url);
    if (!res.ok) return res;
    const text = await res.text();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return new Response(text, { status: 200 });
  };
  globalThis.fetch = cachingFetch as typeof fetch;
  const p = loadGameData(DEFAULT_DATA_URL, () => {}, homebrew, uploads).finally(() => {
    globalThis.fetch = origFetch;
  });
  cached.set(key, p);
  return p;
}
